//! An image file as a 32-bit premultiplied GDI bitmap, decoded by WIC.
use std::ffi::c_void;
use std::path::Path;
use std::ptr;

use windows::core::HSTRING;
use windows::Win32::Foundation::{E_FAIL, E_OUTOFMEMORY, GENERIC_READ};
use windows::Win32::Graphics::Gdi::{
    CreateDIBSection, DeleteObject, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS, HBITMAP,
};
use windows::Win32::Graphics::Imaging::{
    CLSID_WICImagingFactory, GUID_WICPixelFormat32bppPBGRA, IWICBitmapSource, IWICImagingFactory,
    WICBitmapDitherTypeNone, WICBitmapInterpolationModeFant, WICBitmapPaletteTypeCustom,
    WICDecodeMetadataCacheOnDemand,
};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};

const BYTES_PER_PIXEL: u32 = 4;
const CHANNELS: usize = 4;
const BITS_PER_PIXEL: u16 = 32;

/// A bitmap deleted when dropped, unless taken with [`Bitmap::into_handle`].
pub struct Bitmap {
    handle: HBITMAP,
    width: u32,
    height: u32,
}

// SAFETY: a GDI bitmap handle belongs to the process, not to the thread that made it
unsafe impl Send for Bitmap {}

impl Drop for Bitmap {
    fn drop(&mut self) {
        if self.handle.is_invalid() {
            return;
        }

        // SAFETY: the handle is owned by this value and deleted once
        let is_deleted = unsafe { DeleteObject(self.handle.into()) };
        debug_assert!(is_deleted.as_bool(), "DeleteObject");
    }
}

/// `size` shrunk to fit inside `bounds`, keeping its shape; never enlarged.
pub fn fit(size: (u32, u32), bounds: (u32, u32)) -> (u32, u32) {
    let (width, height) = (u64::from(size.0.max(1)), u64::from(size.1.max(1)));
    let (most_wide, most_high) = (u64::from(bounds.0.max(1)), u64::from(bounds.1.max(1)));
    let is_fitting = width <= most_wide && height <= most_high;
    if is_fitting {
        return size;
    }

    let is_wider = width * most_high >= height * most_wide;
    let (wide, high) = if is_wider {
        (most_wide, height * most_wide / width)
    } else {
        (width * most_high / height, most_high)
    };
    let narrow = |value: u64| u32::try_from(value.max(1)).unwrap_or(u32::MAX);
    (narrow(wide), narrow(high))
}

/// Puts premultiplied pixels over white, for a control that ignores alpha.
fn over_white(pixels: &mut [u8]) {
    for [blue, green, red, alpha] in pixels.as_chunks_mut::<CHANNELS>().0 {
        let rest = u8::MAX - *alpha;
        for channel in [blue, green, red] {
            *channel = channel.saturating_add(rest);
        }
        *alpha = u8::MAX;
    }
}

/// The first frame of `path`, converted and scaled to fit a square of `limit`.
fn decode(path: &Path, limit: u32) -> windows::core::Result<(IWICBitmapSource, u32, u32)> {
    // SAFETY: COM is initialised on the calling thread and no aggregation is asked for
    let factory: IWICImagingFactory =
        unsafe { CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER) }?;
    // SAFETY: the file name is nul-terminated and outlives the call
    let decoder = unsafe {
        factory.CreateDecoderFromFilename(
            &HSTRING::from(path),
            None,
            GENERIC_READ,
            WICDecodeMetadataCacheOnDemand,
        )
    }?;
    // SAFETY: `decoder` is live
    let frame = unsafe { decoder.GetFrame(0) }?;
    let (mut width, mut height) = (0, 0);
    // SAFETY: both out pointers are writable
    unsafe { frame.GetSize(&raw mut width, &raw mut height) }?;
    let (wide, high) = fit((width, height), (limit, limit));
    // SAFETY: `factory` is live
    let scaler = unsafe { factory.CreateBitmapScaler() }?;
    // SAFETY: `frame` is a live source
    unsafe { scaler.Initialize(&frame, wide, high, WICBitmapInterpolationModeFant) }?;
    // SAFETY: `factory` is live
    let converter = unsafe { factory.CreateFormatConverter() }?;
    // SAFETY: `scaler` is a live source and the format is a static GUID
    unsafe {
        converter.Initialize(
            &scaler,
            &GUID_WICPixelFormat32bppPBGRA,
            WICBitmapDitherTypeNone,
            None,
            0.0,
            WICBitmapPaletteTypeCustom,
        )
    }?;
    Ok((converter.into(), wide, high))
}

impl Bitmap {
    /// Decodes `path`, no side longer than `limit`; `is_opaque` flattens alpha onto white.
    pub fn load(path: &Path, limit: u32, is_opaque: bool) -> windows::core::Result<Self> {
        let (source, width, height) = decode(path, limit)?;
        let stride = width.checked_mul(BYTES_PER_PIXEL).ok_or(E_OUTOFMEMORY)?;
        let length = usize::try_from(u64::from(stride) * u64::from(height))?;
        let info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: u32::try_from(size_of::<BITMAPINFOHEADER>())?,
                biWidth: i32::try_from(width)?,
                // Negative: the first row is the top one, as WIC writes it
                biHeight: -i32::try_from(height)?,
                biPlanes: 1,
                biBitCount: BITS_PER_PIXEL,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bits: *mut c_void = ptr::null_mut();
        // SAFETY: `info` describes the section and `bits` receives its memory
        let section = unsafe {
            CreateDIBSection(
                None,
                &raw const info,
                DIB_RGB_COLORS,
                &raw mut bits,
                None,
                0,
            )
        };
        let bitmap = Self {
            handle: section?,
            width,
            height,
        };
        if bits.is_null() {
            return Err(E_FAIL.into());
        }

        // SAFETY: the section holds `length` bytes, owned by `bitmap`, with no other borrow
        let pixels = unsafe { std::slice::from_raw_parts_mut(bits.cast::<u8>(), length) };
        // SAFETY: a null rectangle copies the whole image into the sized buffer
        unsafe { source.CopyPixels(ptr::null(), stride, pixels) }?;
        if is_opaque {
            over_white(pixels);
        }
        Ok(bitmap)
    }

    /// The handle, still owned by this value.
    pub fn handle(&self) -> HBITMAP {
        self.handle
    }

    /// Width and height in pixels.
    pub fn size(&self) -> (u32, u32) {
        (self.width, self.height)
    }

    /// Gives the handle to a caller that deletes it.
    pub fn into_handle(mut self) -> HBITMAP {
        std::mem::take(&mut self.handle)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RED: u8 = 10;
    const GREEN: u8 = 20;
    const BLUE: u8 = 30;
    const OPAQUE: u8 = 255;

    #[test]
    fn fits_without_enlarging_or_distorting() {
        assert_eq!(fit((100, 50), (200, 200)), (100, 50));
        assert_eq!(fit((400, 200), (100, 100)), (100, 50));
        assert_eq!(fit((200, 400), (100, 100)), (50, 100));
        assert_eq!(fit((10_000, 1), (100, 100)), (100, 1));
    }

    #[test]
    fn flattens_alpha_onto_white() {
        let mut pixels = [0, 0, 0, 0, RED, GREEN, BLUE, OPAQUE];
        over_white(&mut pixels);
        assert_eq!(
            pixels,
            [OPAQUE, OPAQUE, OPAQUE, OPAQUE, RED, GREEN, BLUE, OPAQUE]
        );
    }
}
