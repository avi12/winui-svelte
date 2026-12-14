//! The COM object a preview host drives. `DoPreview` returns at once; a worker
//! asks the app and the apartment shows the answer.
#![expect(
    clippy::ref_as_ptr,
    clippy::inline_always,
    reason = "emitted by the implement macro"
)]
use std::cell::RefCell;
use std::ffi::c_void;
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use windows::core::{implement, IUnknown, Interface, Ref, BOOL, GUID};
use windows::Win32::Foundation::{
    ERROR_ALREADY_INITIALIZED, E_FAIL, E_OUTOFMEMORY, E_POINTER, E_UNEXPECTED, HWND, RECT, S_FALSE,
};
use windows::Win32::System::Com::{
    CoInitializeEx, CoUninitialize, IClassFactory, IStream, COINIT_MULTITHREADED,
};
use windows::Win32::System::Ole::{
    IObjectWithSite, IObjectWithSite_Impl, IOleWindow, IOleWindow_Impl,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetFocus, SetFocus};
use windows::Win32::UI::Shell::PropertiesSystem::{
    IInitializeWithStream, IInitializeWithStream_Impl,
};
use windows::Win32::UI::Shell::{IPreviewHandler, IPreviewHandler_Impl};
use windows::Win32::UI::WindowsAndMessaging::MSG;
use winui_svelte_thumbnail::bitmap::Bitmap;
use winui_svelte_thumbnail::link::Link;
use winui_svelte_thumbnail::live::Hold;
use winui_svelte_thumbnail::scratch::Scratch;

use crate::preview::apartment::Mailbox;
use crate::preview::view::{Content, Ready, View};

const STREAM_LIMIT_BYTES: u64 = 64 * 1024 * 1024;
const MAXIMUM_PICTURE_SIDE: u32 = 4096;
const REPLY_WAIT: Duration = Duration::from_secs(30);

/// What the app can answer with: `PreviewKind` of the JavaScript side.
#[derive(Clone, Copy)]
enum Reply {
    Text,
    Image,
}

impl Reply {
    fn parse(reply: &str) -> Option<Self> {
        match reply {
            "text" => Some(Self::Text),
            "image" => Some(Self::Image),
            _ => None,
        }
    }
}

// Used only on the apartment's thread: not agile, or calls would arrive on any
// thread, where the child window cannot be destroyed
#[implement(
    IPreviewHandler,
    IInitializeWithStream,
    IOleWindow,
    IObjectWithSite,
    Agile = false
)]
struct PreviewHandler {
    link: Link,
    mailbox: Mailbox,
    view: View,
    scratch: RefCell<Option<Arc<Scratch>>>,
    site: RefCell<Option<IUnknown>>,
    _hold: Hold,
}

pub(super) fn factory(link: Link, mailbox: Mailbox) -> IClassFactory {
    // The factory is only called on the apartment that registered it
    winui_svelte_thumbnail::factory::factory(move || -> IUnknown {
        let handler = PreviewHandler {
            link: link.clone(),
            mailbox: mailbox.clone(),
            view: View::default(),
            scratch: RefCell::new(None),
            site: RefCell::new(None),
            _hold: Hold::new(),
        };
        IPreviewHandler::from(handler).into()
    })
}

/// The app's answer as something to show; `none` or a failure shows nothing.
fn fetch(link: &Link, scratch: &Scratch, side: u32) -> Option<Content> {
    let request = scratch.request("preview");
    let reply = link.deliver(&request, REPLY_WAIT).ok()?;
    match Reply::parse(&reply)? {
        Reply::Text => Content::text(scratch.output()).ok(),
        Reply::Image => {
            // SAFETY: the first COM call on this worker thread, for WIC
            unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }
                .ok()
                .ok()?;
            let bitmap = Bitmap::load(scratch.output(), side, true);
            // SAFETY: balances the initialisation; every WIC object is released
            unsafe { CoUninitialize() };
            bitmap.ok().map(Content::Image)
        }
    }
}

impl IInitializeWithStream_Impl for PreviewHandler_Impl {
    fn Initialize(&self, stream: Ref<IStream>, _mode: u32) -> windows::core::Result<()> {
        let stream = stream.as_ref().ok_or(E_POINTER)?;
        if self.scratch.borrow().is_some() {
            return Err(ERROR_ALREADY_INITIALIZED.to_hresult().into());
        }

        let copy = Scratch::copy_of(stream, STREAM_LIMIT_BYTES)?;
        self.scratch.replace(Some(Arc::new(copy)));
        Ok(())
    }
}

/// # Safety
///
/// `area` is null or readable.
unsafe fn read_area(area: *const RECT) -> windows::core::Result<RECT> {
    // SAFETY: the caller's contract
    let area = unsafe { area.as_ref() };
    Ok(*area.ok_or(E_POINTER)?)
}

impl IPreviewHandler_Impl for PreviewHandler_Impl {
    fn SetWindow(&self, parent: HWND, area: *const RECT) -> windows::core::Result<()> {
        // SAFETY: COM passes a readable rectangle
        let area = unsafe { read_area(area) }?;
        self.view.place(Some(parent), area);
        Ok(())
    }

    fn SetRect(&self, area: *const RECT) -> windows::core::Result<()> {
        // SAFETY: COM passes a readable rectangle
        let area = unsafe { read_area(area) }?;
        self.view.place(None, area);
        Ok(())
    }

    fn DoPreview(&self) -> windows::core::Result<()> {
        let scratch = self.scratch.borrow().clone().ok_or(E_UNEXPECTED)?;
        let generation = self.view.clear();
        let side = self.view.longest_side().clamp(1, MAXIMUM_PICTURE_SIDE);
        let view = self.view.clone();
        let link = self.link.clone();
        let mailbox = self.mailbox.clone();
        let hold = Hold::new();
        thread::Builder::new()
            .spawn(move || {
                if let Some(content) = fetch(&link, &scratch, side) {
                    mailbox.post(Ready {
                        view,
                        generation,
                        content,
                    });
                }
                drop(hold);
            })
            .map_err(|_| E_OUTOFMEMORY)?;
        Ok(())
    }

    fn Unload(&self) -> windows::core::Result<()> {
        self.view.clear();
        self.scratch.take();
        Ok(())
    }

    // Only the host calls this, when the user tabs into the preview
    fn SetFocus(&self) -> windows::core::Result<()> {
        let child = self.view.child().ok_or(E_FAIL)?;
        // SAFETY: our own child, on its thread
        unsafe { SetFocus(Some(child)) }?;
        Ok(())
    }

    fn QueryFocus(&self) -> windows::core::Result<HWND> {
        // SAFETY: a plain query of this thread's focus
        let focused = unsafe { GetFocus() };
        if focused.is_invalid() {
            return Err(E_FAIL.into());
        }

        Ok(focused)
    }

    fn TranslateAccelerator(&self, _message: *const MSG) -> windows::core::Result<()> {
        // Not handled
        Err(S_FALSE.into())
    }
}

impl IOleWindow_Impl for PreviewHandler_Impl {
    fn GetWindow(&self) -> windows::core::Result<HWND> {
        Ok(self.view.window())
    }

    fn ContextSensitiveHelp(&self, _enter: BOOL) -> windows::core::Result<()> {
        Ok(())
    }
}

impl IObjectWithSite_Impl for PreviewHandler_Impl {
    fn SetSite(&self, site: Ref<IUnknown>) -> windows::core::Result<()> {
        // The old site is released after the borrow ends
        let previous = self.site.replace(site.cloned());
        drop(previous);
        Ok(())
    }

    fn GetSite(&self, iid: *const GUID, object: *mut *mut c_void) -> windows::core::Result<()> {
        let is_null = iid.is_null() || object.is_null();
        if is_null {
            return Err(E_POINTER.into());
        }

        let site = self.site.borrow().clone().ok_or(E_FAIL)?;
        // SAFETY: both pointers were checked and COM owns their validity
        unsafe { site.query(iid, object) }.ok()
    }
}
