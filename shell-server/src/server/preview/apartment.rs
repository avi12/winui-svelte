//! The STA thread: it registers the preview classes, pumps messages and shows
//! what the workers have fetched.
use std::sync::mpsc::{self, Receiver, Sender};
use std::thread::{self, JoinHandle};

use windows::core::GUID;
use windows::Win32::Foundation::{E_FAIL, LPARAM, WPARAM};
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::WindowsAndMessaging::{
    DispatchMessageW, GetMessageW, PeekMessageW, PostThreadMessageW, TranslateMessage, MSG,
    PM_NOREMOVE, WM_APP, WM_QUIT,
};
use winui_svelte_thumbnail::link::Link;

use crate::classes::Registrations;
use crate::preview::handler;
use crate::preview::view::Ready;

/// How a worker hands its result back to the apartment.
#[derive(Clone)]
pub(super) struct Mailbox {
    thread: u32,
    ready: Sender<Ready>,
}

impl Mailbox {
    pub(super) fn post(&self, ready: Ready) {
        if self.ready.send(ready).is_err() {
            return;
        }

        // SAFETY: a thread message with no pointers in it
        let posted = unsafe { PostThreadMessageW(self.thread, WM_APP, WPARAM(0), LPARAM(0)) };
        // It fails only once the apartment has stopped, with nothing left to show
        drop(posted);
    }
}

pub(crate) struct Apartment {
    thread: u32,
    pump: JoinHandle<windows::core::Result<()>>,
}

fn pump(results: &Receiver<Ready>) {
    let mut message = MSG::default();
    loop {
        // SAFETY: `message` is writable; 0 is `WM_QUIT` and -1 a failure
        let has_message = unsafe { GetMessageW(&raw mut message, None, 0, 0) }.0 > 0;
        if !has_message {
            break;
        }
        let is_result = message.hwnd.is_invalid() && message.message == WM_APP;
        if is_result {
            for ready in results.try_iter() {
                ready.show();
            }
            continue;
        }

        // SAFETY: `message` was just received; the result only says whether it was a key
        let _is_translated = unsafe { TranslateMessage(&raw const message) };
        // SAFETY: `message` was just received
        unsafe { DispatchMessageW(&raw const message) };
    }
}

fn serve(classes: Vec<(GUID, Link)>, started: &Sender<u32>) -> windows::core::Result<()> {
    let mut message = MSG::default();
    // SAFETY: creates this thread's message queue before anyone posts to it
    let _is_waiting = unsafe { PeekMessageW(&raw mut message, None, 0, 0, PM_NOREMOVE) };
    // SAFETY: the first COM call on this thread
    unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.ok()?;
    // SAFETY: a plain query
    let thread = unsafe { GetCurrentThreadId() };
    let (ready, results) = mpsc::channel();
    let mailbox = Mailbox { thread, ready };
    let mut registrations = Registrations::default();
    for (id, link) in classes {
        registrations.add(id, handler::factory(link, mailbox.clone()))?;
    }
    started.send(thread).map_err(|_| E_FAIL)?;
    pump(&results);
    registrations.revoke()?;
    // SAFETY: balances the initialisation above, after every object is released
    unsafe { CoUninitialize() };
    Ok(())
}

impl Apartment {
    /// No thread at all when there is nothing to preview.
    pub(crate) fn start(
        classes: Vec<(GUID, Link)>,
    ) -> Result<Option<Self>, Box<dyn std::error::Error>> {
        if classes.is_empty() {
            return Ok(None);
        }

        let (started, wait) = mpsc::channel();
        let pump = thread::Builder::new().spawn(move || serve(classes, &started))?;
        let Ok(thread) = wait.recv() else {
            pump.join().map_err(|_| "the preview thread failed")??;
            return Err("the preview thread stopped".into());
        };
        Ok(Some(Self { thread, pump }))
    }

    pub(crate) fn stop(self) -> Result<(), Box<dyn std::error::Error>> {
        // SAFETY: a thread message with no pointers in it
        unsafe { PostThreadMessageW(self.thread, WM_QUIT, WPARAM(0), LPARAM(0)) }?;
        self.pump
            .join()
            .map_err(|_| "the preview thread failed")??;
        Ok(())
    }
}
