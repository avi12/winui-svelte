//! The setup has no window of its own: native message boxes say that it is
//! working, that it is done, or why it failed.

use crate::error::{describe_chain, SetupError};
use std::sync::mpsc;
use std::thread::{sleep, spawn, JoinHandle};
use std::time::Duration;
use windows::core::HSTRING;
use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::WindowsAndMessaging::{
    MessageBoxW, PostThreadMessageW, MB_ICONERROR, MB_ICONINFORMATION, MB_OK, MB_SETFOREGROUND,
    MESSAGEBOX_STYLE, WM_QUIT,
};

/// How often the progress box is asked to close until its thread has ended.
const CLOSE_RETRY: Duration = Duration::from_millis(50);

/// Returns when the user dismisses it, or when its thread gets `WM_QUIT`.
fn show(product_name: &str, message: &str, icon: MESSAGEBOX_STYLE) {
    // SAFETY: both strings outlive the call, which blocks until it is dismissed.
    unsafe {
        MessageBoxW(
            None,
            &HSTRING::from(message),
            &HSTRING::from(product_name),
            MB_OK | icon | MB_SETFOREGROUND,
        );
    }
}

fn progress_text(product_name: &str, pinned_version: Option<&str>) -> String {
    let product = pinned_version.map_or_else(
        || product_name.to_owned(),
        |version| format!("{product_name} {version}"),
    );
    format!("Installing {product}. This message closes by itself when it is done.")
}

/// A message box on its own thread for as long as the install runs; dropping
/// it closes the box.
pub(crate) struct Progress {
    thread_id: u32,
    thread: JoinHandle<()>,
}

impl Progress {
    pub(crate) fn show(product_name: &'static str, pinned_version: Option<&str>) -> Option<Self> {
        let text = progress_text(product_name, pinned_version);
        let (sender, receiver) = mpsc::channel();
        let thread = spawn(move || {
            // SAFETY: no preconditions; it only reads the calling thread's id.
            let thread_id = unsafe { GetCurrentThreadId() };
            // The receiver waits for this send, so it cannot be gone.
            let _ = sender.send(thread_id);
            show(product_name, &text, MB_ICONINFORMATION);
        });
        let thread_id = receiver.recv().ok()?;
        Some(Self { thread_id, thread })
    }
}

impl Drop for Progress {
    fn drop(&mut self) {
        // WM_QUIT ends the box's modal loop. The thread may not have a message
        // queue yet, so the post fails until it does: retry until it has ended.
        while !self.thread.is_finished() {
            // SAFETY: posting to a thread id has no memory preconditions.
            let posted =
                unsafe { PostThreadMessageW(self.thread_id, WM_QUIT, WPARAM(0), LPARAM(0)) };
            // A failed post is retried on the next pass.
            drop(posted);
            sleep(CLOSE_RETRY);
        }
    }
}

fn installed_text(product_name: &str, version: &str) -> String {
    format!(
        "{product_name} {version} is installed. Start it from the Start menu; \
         remove it from Settings, Apps, Installed apps."
    )
}

pub(crate) fn show_installed(product_name: &str, version: &str) {
    show(
        product_name,
        &installed_text(product_name, version),
        MB_ICONINFORMATION,
    );
}

pub(crate) fn show_error(product_name: &str, error: &SetupError) {
    let message = format!(
        "{product_name} could not be installed.\n\n{}",
        describe_chain(error)
    );
    show(product_name, &message, MB_ICONERROR);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn progress_names_the_pinned_version() {
        assert!(progress_text("Example", Some("1.2.3")).starts_with("Installing Example 1.2.3."));
        assert!(progress_text("Example", None).starts_with("Installing Example."));
    }
}
