//! What one preview shows: a read-only text box or a picture, always a child of
//! the host's window.
use std::fs::File;
use std::io::Read;
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, RECT, WPARAM};
use windows::Win32::System::SystemServices::{SS_BITMAP, SS_REALSIZECONTROL};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DestroyWindow, IsWindow, SendMessageW, SetWindowPos, SetWindowTextW,
    ES_MULTILINE, ES_READONLY, IMAGE_BITMAP, STM_SETIMAGE, SWP_NOACTIVATE, SWP_NOZORDER,
    WINDOW_STYLE, WS_CHILD, WS_EX_NOPARENTNOTIFY, WS_VISIBLE, WS_VSCROLL,
};
use winui_svelte_thumbnail::bitmap::{fit, Bitmap};

const MAXIMUM_TEXT_BYTES: u64 = 1024 * 1024;

pub(super) enum Content {
    /// Nul-free, with the line ends an edit control wants.
    Text(HSTRING),
    Image(Bitmap),
}

impl Content {
    /// The first part of a UTF-8 file.
    pub(super) fn text(path: &Path) -> std::io::Result<Self> {
        let mut bytes = Vec::new();
        File::open(path)?
            .take(MAXIMUM_TEXT_BYTES)
            .read_to_end(&mut bytes)?;
        Ok(Self::Text(edit_text(&bytes).as_str().into()))
    }
}

fn edit_text(bytes: &[u8]) -> String {
    let text = String::from_utf8_lossy(bytes);
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
    text.replace('\0', "")
        .replace("\r\n", "\n")
        .replace('\n', "\r\n")
}

#[derive(Default)]
struct State {
    parent: HWND,
    area: RECT,
    child: Option<HWND>,
    /// Alive while the picture control shows it.
    picture: Option<Bitmap>,
    /// Which preview the state belongs to: a late result is dropped.
    generation: u32,
}

// SAFETY: window handles are only used on the apartment's thread; the lock only
// lets a worker carry the shared view back to it
unsafe impl Send for State {}

#[derive(Clone, Default)]
pub(super) struct View(Arc<Mutex<State>>);

/// A picture keeps its shape, centred; text fills the area.
fn placement(area: RECT, picture: Option<(u32, u32)>) -> RECT {
    let Some(picture) = picture else {
        return area;
    };

    let width = (area.right - area.left).max(0);
    let height = (area.bottom - area.top).max(0);
    let (wide, high) = fit(picture, (width.unsigned_abs(), height.unsigned_abs()));
    let wide = i32::try_from(wide).unwrap_or(width);
    let high = i32::try_from(high).unwrap_or(height);
    let left = area.left + (width - wide) / 2;
    let top = area.top + (height - high) / 2;
    RECT {
        left,
        top,
        right: left + wide,
        bottom: top + high,
    }
}

/// A child that takes no focus and sends the host's process no notifications.
fn child(
    parent: HWND,
    class: PCWSTR,
    style: WINDOW_STYLE,
    place: RECT,
) -> windows::core::Result<HWND> {
    // SAFETY: a system window class; no creation parameter is passed
    unsafe {
        CreateWindowExW(
            WS_EX_NOPARENTNOTIFY,
            class,
            PCWSTR::null(),
            WS_CHILD | WS_VISIBLE | style,
            place.left,
            place.top,
            place.right - place.left,
            place.bottom - place.top,
            Some(parent),
            None,
            None,
            None,
        )
    }
}

fn create(parent: HWND, area: RECT, content: &Content) -> windows::core::Result<HWND> {
    match content {
        Content::Text(text) => {
            let style = u32::try_from(ES_MULTILINE | ES_READONLY)?;
            let style = WINDOW_STYLE(style) | WS_VSCROLL;
            let window = child(parent, w!("EDIT"), style, area)?;
            // SAFETY: `window` was just created and the string is nul-terminated
            unsafe { SetWindowTextW(window, text) }?;
            Ok(window)
        }
        Content::Image(bitmap) => {
            let style = WINDOW_STYLE(SS_BITMAP.0 | SS_REALSIZECONTROL.0);
            let place = placement(area, Some(bitmap.size()));
            let window = child(parent, w!("STATIC"), style, place)?;
            let kind = WPARAM(usize::try_from(IMAGE_BITMAP.0)?);
            let handle = LPARAM(bitmap.handle().0.expose_provenance().cast_signed());
            // SAFETY: the view keeps the bitmap alive for as long as the control
            unsafe { SendMessageW(window, STM_SETIMAGE, Some(kind), Some(handle)) };
            Ok(window)
        }
    }
}

fn destroy(window: HWND) {
    // SAFETY: a plain query; the host may have destroyed its window and ours with it
    let is_alive = unsafe { IsWindow(Some(window)) };
    if !is_alive.as_bool() {
        return;
    }

    // SAFETY: `window` is our child, on the thread that created it
    if let Err(error) = unsafe { DestroyWindow(window) } {
        debug_assert!(false, "DestroyWindow: {error}");
    }
}

impl View {
    /// Never held across a window call: those can run the host's next call here.
    fn state(&self) -> MutexGuard<'_, State> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(super) fn place(&self, parent: Option<HWND>, area: RECT) {
        let (child, place) = {
            let mut state = self.state();
            if let Some(parent) = parent {
                state.parent = parent;
            }
            state.area = area;
            let picture = state.picture.as_ref().map(Bitmap::size);
            (state.child, placement(area, picture))
        };
        let Some(child) = child else {
            return;
        };

        // SAFETY: moves our own child; a destroyed one only makes the call fail
        let moved = unsafe {
            SetWindowPos(
                child,
                None,
                place.left,
                place.top,
                place.right - place.left,
                place.bottom - place.top,
                SWP_NOZORDER | SWP_NOACTIVATE,
            )
        };
        // A child the host already destroyed has nowhere to move
        drop(moved);
    }

    /// The child when there is one, else the host's window.
    pub(super) fn window(&self) -> HWND {
        let state = self.state();
        state.child.unwrap_or(state.parent)
    }

    pub(super) fn child(&self) -> Option<HWND> {
        self.state().child
    }

    /// The larger side of the area, for decoding a picture no bigger than needed.
    pub(super) fn longest_side(&self) -> u32 {
        let area = self.state().area;
        let side = (area.right - area.left).max(area.bottom - area.top);
        u32::try_from(side).unwrap_or(0)
    }

    /// Removes what is shown and returns the generation of what comes next.
    pub(super) fn clear(&self) -> u32 {
        let (child, picture, generation) = {
            let mut state = self.state();
            state.generation = state.generation.wrapping_add(1);
            (state.child.take(), state.picture.take(), state.generation)
        };
        if let Some(child) = child {
            destroy(child);
        }
        // Only after the control that showed it
        drop(picture);
        generation
    }
}

/// A worker's result on its way to the apartment.
pub(super) struct Ready {
    pub(super) view: View,
    pub(super) generation: u32,
    pub(super) content: Content,
}

impl Ready {
    pub(super) fn show(self) {
        let (parent, area) = {
            let state = self.view.state();
            let is_stale = state.generation != self.generation;
            if is_stale {
                return;
            }
            (state.parent, state.area)
        };
        // A host that has gone away leaves nothing to show it in
        let Ok(window) = create(parent, area, &self.content) else {
            return;
        };

        let mut state = self.view.state();
        let is_stale = state.generation != self.generation;
        if is_stale {
            drop(state);
            destroy(window);
            return;
        }

        state.child = Some(window);
        if let Content::Image(bitmap) = self.content {
            state.picture = Some(bitmap);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LEFT: i32 = 10;
    const TOP: i32 = 20;
    const RIGHT: i32 = 110;
    const BOTTOM: i32 = 220;
    const PICTURE_TOP: i32 = 95;
    const PICTURE_BOTTOM: i32 = 145;

    #[test]
    fn gives_an_edit_control_its_line_ends() {
        assert_eq!(edit_text("\u{feff}a\nb\r\nc\0".as_bytes()), "a\r\nb\r\nc");
    }

    #[test]
    fn centres_a_picture_and_fills_with_text() {
        let area = RECT {
            left: LEFT,
            top: TOP,
            right: RIGHT,
            bottom: BOTTOM,
        };
        assert_eq!(placement(area, None), area);
        let picture = RECT {
            left: LEFT,
            top: PICTURE_TOP,
            right: RIGHT,
            bottom: PICTURE_BOTTOM,
        };
        assert_eq!(placement(area, Some((200, 100))), picture);
    }
}
