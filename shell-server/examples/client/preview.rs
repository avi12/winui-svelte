//! A preview host whose window is never shown.
use std::thread;
use std::time::{Duration, Instant};

use windows::core::{w, Interface, GUID, HSTRING, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, RECT, WPARAM};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_LOCAL_SERVER, STGM_READ};
use windows::Win32::UI::Shell::PropertiesSystem::IInitializeWithStream;
use windows::Win32::UI::Shell::{IPreviewHandler, SHCreateStreamOnFileEx};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DestroyWindow, DispatchMessageW, FindWindowExW, PeekMessageW,
    SendMessageTimeoutW, MSG, PM_REMOVE, SMTO_ABORTIFHUNG, WM_GETTEXT, WS_EX_NOACTIVATE,
    WS_EX_TOOLWINDOW, WS_POPUP,
};

use crate::Outcome;

const WIDTH: i32 = 400;
const HEIGHT: i32 = 300;
const WAIT: Duration = Duration::from_secs(40);
const UNLOAD_WAIT: Duration = Duration::from_secs(5);
const PAUSE: Duration = Duration::from_millis(20);
const SEND_MILLISECONDS: u32 = 2000;
const TEXT_UNITS: usize = 1024;

/// Answers what the server's thread sends to the parent window.
fn pump() {
    let mut message = MSG::default();
    // SAFETY: `message` is writable
    while unsafe { PeekMessageW(&raw mut message, None, 0, 0, PM_REMOVE) }.as_bool() {
        // SAFETY: `message` was just received
        unsafe { DispatchMessageW(&raw const message) };
    }
}

fn text_child(parent: HWND) -> Option<HWND> {
    // SAFETY: a plain search of our own window's children
    unsafe { FindWindowExW(Some(parent), None, w!("EDIT"), PCWSTR::null()) }.ok()
}

/// The text of another process's edit control.
fn text_of(window: HWND) -> Option<String> {
    let mut buffer = [0_u16; TEXT_UNITS];
    let mut length = 0;
    let capacity = WPARAM(buffer.len());
    let target = LPARAM(buffer.as_mut_ptr().expose_provenance().cast_signed());
    // SAFETY: `buffer` is writable for `capacity` units; the system marshals it
    let sent = unsafe {
        SendMessageTimeoutW(
            window,
            WM_GETTEXT,
            capacity,
            target,
            SMTO_ABORTIFHUNG,
            SEND_MILLISECONDS,
            Some(&raw mut length),
        )
    };
    let units = buffer.get(..length)?;
    (sent.0 != 0 && length > 0).then(|| String::from_utf16_lossy(units))
}

fn shown_text(parent: HWND) -> Outcome<String> {
    let deadline = Instant::now() + WAIT;
    loop {
        let is_expired = Instant::now() >= deadline;
        if is_expired {
            break;
        }
        pump();
        if let Some(text) = text_child(parent).and_then(text_of) {
            return Ok(text);
        }
        thread::sleep(PAUSE);
    }
    Err("no preview appeared".into())
}

/// Whether the child outlives `Unload`. A preview unloaded while the handler is
/// still creating its child is destroyed just after, so this waits.
fn remains(parent: HWND) -> bool {
    let deadline = Instant::now() + UNLOAD_WAIT;
    loop {
        let is_waiting = text_child(parent).is_some() && Instant::now() < deadline;
        if !is_waiting {
            break;
        }
        pump();
        thread::sleep(PAUSE);
    }
    text_child(parent).is_some()
}

fn preview(id: GUID, path: &str, parent: HWND) -> Outcome<()> {
    // SAFETY: COM is initialised and no aggregation is asked for
    let handler: IPreviewHandler =
        unsafe { CoCreateInstance(&raw const id, None, CLSCTX_LOCAL_SERVER) }?;
    let path = HSTRING::from(path);
    // SAFETY: the string is live and nul-terminated
    let stream = unsafe { SHCreateStreamOnFileEx(&path, STGM_READ.0, 0, false, None) }?;
    let initializer: IInitializeWithStream = handler.cast()?;
    // SAFETY: both interfaces are live
    unsafe { initializer.Initialize(&stream, STGM_READ.0) }?;
    let area = RECT {
        left: 0,
        top: 0,
        right: WIDTH,
        bottom: HEIGHT,
    };
    // SAFETY: `parent` is live and `area` readable
    unsafe { handler.SetWindow(parent, &raw const area) }?;
    // SAFETY: the handler is initialised
    unsafe { handler.DoPreview() }?;
    println!("shown {}", shown_text(parent)?);
    // SAFETY: the handler is live
    unsafe { handler.Unload() }?;
    println!("child after unload {}", remains(parent));
    Ok(())
}

pub(super) fn host(id: GUID, path: &str) -> Outcome<()> {
    // SAFETY: a system window class; without `WS_VISIBLE` nothing is ever shown
    let parent = unsafe {
        CreateWindowExW(
            WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
            w!("STATIC"),
            PCWSTR::null(),
            WS_POPUP,
            0,
            0,
            WIDTH,
            HEIGHT,
            None,
            None,
            None,
            None,
        )
    }?;
    let outcome = preview(id, path, parent);
    // SAFETY: our own window, on its thread
    unsafe { DestroyWindow(parent) }?;
    outcome
}
