//! Thumbnails, asked of the DLL as the thumbnail cache does, or of the shell.
use windows::core::{Interface, GUID, HSTRING};
use windows::Win32::Foundation::SIZE;
use windows::Win32::Graphics::Gdi::{DeleteObject, GetObjectW, BITMAP, HBITMAP};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_LOCAL_SERVER, STGM_READ};
use windows::Win32::UI::Shell::PropertiesSystem::IInitializeWithStream;
use windows::Win32::UI::Shell::{
    IShellItemImageFactory, IThumbnailProvider, SHCreateItemFromParsingName,
    SHCreateStreamOnFileEx, SIIGBF_THUMBNAILONLY, WTS_ALPHATYPE,
};

use crate::Outcome;

const SHELL_SIDE: i32 = 96;

/// The width, height and middle pixel of a bitmap, which is then deleted.
fn describe(bitmap: HBITMAP) -> Outcome<String> {
    let mut details = BITMAP::default();
    let length = i32::try_from(size_of::<BITMAP>())?;
    // SAFETY: `details` is writable for `length` bytes
    let written = unsafe { GetObjectW(bitmap.into(), length, Some((&raw mut details).cast())) };
    let text = (written != 0)
        .then(|| {
            let (width, height) = (details.bmWidth, details.bmHeight);
            let middle = pixel(&details).unwrap_or_default();
            format!("{width}x{height} {middle}")
        })
        .ok_or("not a bitmap");
    // SAFETY: the caller owns the thumbnail and deletes it once
    let is_deleted = unsafe { DeleteObject(bitmap.into()) };
    if !is_deleted.as_bool() {
        return Err("not deleted".into());
    }
    Ok(text?)
}

/// The middle pixel as `rrggbb`, of a DIB section (what both callers get).
const BITS_PER_PIXEL: u16 = 32;
const BYTES_PER_PIXEL: usize = 4;
const COLOR_BYTES: usize = 3;

fn pixel(details: &BITMAP) -> Option<String> {
    let width = usize::try_from(details.bmWidth).ok()?;
    let height = usize::try_from(details.bmHeight).ok()?;
    let stride = usize::try_from(details.bmWidthBytes).ok()?;
    let is_readable = !details.bmBits.is_null() && details.bmBitsPixel == BITS_PER_PIXEL;
    if !is_readable {
        return None;
    }

    // SAFETY: a DIB section's bits hold `height` rows of `stride` bytes while it lives
    let bits = unsafe { std::slice::from_raw_parts(details.bmBits.cast::<u8>(), stride * height) };
    let start = height / 2 * stride + width / 2 * BYTES_PER_PIXEL;
    let [blue, green, red] = bits.get(start..start + COLOR_BYTES)?.try_into().ok()?;
    Some(format!("{red:02x}{green:02x}{blue:02x}"))
}

/// Activates the DLL in its surrogate.
pub(super) fn provider(id: GUID, path: &str, size: u32) -> Outcome<()> {
    // SAFETY: COM is initialised and no aggregation is asked for
    let provider: IThumbnailProvider =
        unsafe { CoCreateInstance(&raw const id, None, CLSCTX_LOCAL_SERVER) }?;
    let path = HSTRING::from(path);
    // SAFETY: the string is live and nul-terminated
    let stream = unsafe { SHCreateStreamOnFileEx(&path, STGM_READ.0, 0, false, None) }?;
    let initializer: IInitializeWithStream = provider.cast()?;
    // SAFETY: both interfaces are live
    unsafe { initializer.Initialize(&stream, STGM_READ.0) }?;
    let mut bitmap = HBITMAP::default();
    let mut alpha = WTS_ALPHATYPE::default();
    // SAFETY: both out pointers are writable
    unsafe { provider.GetThumbnail(size, &raw mut bitmap, &raw mut alpha) }?;
    println!("{}", describe(bitmap)?);
    Ok(())
}

/// What Explorer would draw for the file, never its icon.
pub(super) fn shell(path: &str) -> Outcome<()> {
    // SAFETY: the string is live and nul-terminated
    let factory: IShellItemImageFactory =
        unsafe { SHCreateItemFromParsingName(&HSTRING::from(path), None) }?;
    let size = SIZE {
        cx: SHELL_SIDE,
        cy: SHELL_SIDE,
    };
    // SAFETY: `factory` is live; the caller owns the bitmap
    let bitmap = unsafe { factory.GetImage(size, SIIGBF_THUMBNAILONLY) }?;
    println!("{}", describe(bitmap)?);
    Ok(())
}
