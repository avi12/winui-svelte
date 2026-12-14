//! One thumbnail: the stream becomes a file, the app writes a PNG, WIC reads it.
#![expect(
    clippy::ref_as_ptr,
    clippy::inline_always,
    reason = "emitted by the implement macro"
)]
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use windows::core::{implement, IUnknown, Ref};
use windows::Win32::Foundation::{ERROR_ALREADY_INITIALIZED, E_FAIL, E_POINTER, E_UNEXPECTED};
use windows::Win32::Graphics::Gdi::HBITMAP;
use windows::Win32::System::Com::IStream;
use windows::Win32::UI::Shell::PropertiesSystem::{
    IInitializeWithStream, IInitializeWithStream_Impl,
};
use windows::Win32::UI::Shell::{
    IThumbnailProvider, IThumbnailProvider_Impl, WTSAT_ARGB, WTS_ALPHATYPE,
};

use crate::shared::bitmap::Bitmap;
use crate::shared::link::Link;
use crate::shared::scratch::Scratch;

const STREAM_LIMIT_BYTES: u64 = 64 * 1024 * 1024;
const MAXIMUM_SIZE: u32 = 2560;
const REPLY_WAIT: Duration = Duration::from_secs(10);

#[implement(IThumbnailProvider, IInitializeWithStream)]
struct Provider {
    link: Link,
    scratch: Mutex<Option<Scratch>>,
}

pub(super) fn create(link: Link) -> IUnknown {
    let provider = Provider {
        link,
        scratch: Mutex::new(None),
    };
    IThumbnailProvider::from(provider).into()
}

impl IInitializeWithStream_Impl for Provider_Impl {
    fn Initialize(&self, stream: Ref<IStream>, _mode: u32) -> windows::core::Result<()> {
        let stream = stream.as_ref().ok_or(E_POINTER)?;
        let mut scratch = self.scratch.lock().unwrap_or_else(PoisonError::into_inner);
        if scratch.is_some() {
            return Err(ERROR_ALREADY_INITIALIZED.to_hresult().into());
        }

        *scratch = Some(Scratch::copy_of(stream, STREAM_LIMIT_BYTES)?);
        Ok(())
    }
}

impl IThumbnailProvider_Impl for Provider_Impl {
    fn GetThumbnail(
        &self,
        size: u32,
        bitmap: *mut HBITMAP,
        alpha: *mut WTS_ALPHATYPE,
    ) -> windows::core::Result<()> {
        let is_null = bitmap.is_null() || alpha.is_null();
        if is_null {
            return Err(E_POINTER.into());
        }

        let scratch = self.scratch.lock().unwrap_or_else(PoisonError::into_inner);
        let scratch = scratch.as_ref().ok_or(E_UNEXPECTED)?;
        let size = size.clamp(1, MAXIMUM_SIZE);
        let request = format!("{}\t{size}", scratch.request("thumbnail"));
        let reply = self.link.deliver(&request, REPLY_WAIT);
        if !matches!(reply.as_deref(), Ok("image")) {
            return Err(E_FAIL.into());
        }

        let image = Bitmap::load(scratch.output(), size, false)?;
        // SAFETY: checked above; the caller takes ownership of the bitmap
        unsafe { bitmap.write(image.into_handle()) };
        // SAFETY: checked above
        unsafe { alpha.write(WTSAT_ARGB) };
        Ok(())
    }
}
