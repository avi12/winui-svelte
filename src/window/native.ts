import { DynWin32 } from "@microsoft/dynwinrt/win32/unsafe";
import { addressOf, bind, I32, numberOf, POINTER, U32 } from "#src/win32/win32-calls.js";
import { setWindowLongPointer } from "#src/window/placement/native.js";

export { changeExtendedStyles, changeStyles, ExtendedStyle, hasExtendedStyles, placeTopmost, placeUnder, WindowStyle } from "#src/window/placement/native.js";
export { clearWindowClip, clipSizeOf, clipToRoundedRectangle, excludeFromCapture, extendFrameIntoWholeWindow, isExcludedFromCapture, makeLayeredOpaque, setRoundedCorners } from "#src/window/appearance/native.js";
export { createMessageSource, findLoopCompletionPort, requestFineTimerResolution } from "#src/window/loop/native.js";
export { changeEvent, createNamedEvent, isCompletionPortWaitable, openNamedEvent, waitForHandle } from "#src/window/events/native.js";

// The window's only flat Win32 calls: the rest is WinUI's own API.

const BASE_DPI = 96;

const OWNER_INDEX = -8;

const getDpiForWindow = bind({
  dll: "user32.dll",
  entryPoint: "GetDpiForWindow",
  parameters: ["handle"],
  returnType: U32
});

const setAppUserModelId = bind({
  dll: "shell32.dll",
  entryPoint: "SetCurrentProcessExplicitAppUserModelID",
  parameters: [POINTER],
  returnType: I32
});

/**
 * Names the process for the taskbar and notifications: its windows then group
 * under that id (with the name and icon the app registered for it) rather than
 * under the host program (Node.js). Call it before the first window.
 */
export function joinAppUserModel(appId: string) {
  setAppUserModelId.invoke([DynWin32.wideString(appId)]);
}

/**
 * Device pixels per device-independent pixel for the window `hwnd`. AppWindow
 * sizes in physical pixels; this gives the scale before any content has
 * loaded, when XamlRoot's scale is not yet known.
 */
export function scaleOf(hwnd: bigint) {
  const dpi = numberOf(getDpiForWindow.invoke([DynWin32.handle(hwnd)]).returnValue);
  return dpi > 0 ? dpi / BASE_DPI : 1;
}

const getForegroundWindow = bind({
  dll: "user32.dll",
  entryPoint: "GetForegroundWindow",
  parameters: [],
  returnType: POINTER
});

/** The handle of the window the user is working in; 0 when no window has the foreground. */
export function foregroundWindowHandle() {
  return addressOf(getForegroundWindow.invoke([]).returnValue);
}

/**
 * Makes the window `owner` own the window `hwnd`: the owned window stays above
 * its owner, and closes, minimizes and restores with it.
 */
export function ownWindow({ hwnd, owner }: {
  hwnd: bigint;
  owner: bigint;
}) {
  setWindowLongPointer.invoke([DynWin32.handle(hwnd), DynWin32.i32(OWNER_INDEX), DynWin32.i64(owner)]);
}

const VIRTUAL_SCREEN_LEFT = 76;

const VIRTUAL_SCREEN_TOP = 77;

const VIRTUAL_SCREEN_WIDTH = 78;

const VIRTUAL_SCREEN_HEIGHT = 79;

const getSystemMetrics = bind({
  dll: "user32.dll",
  entryPoint: "GetSystemMetrics",
  parameters: [I32],
  returnType: I32
});

function metricOf(index: number) {
  return numberOf(getSystemMetrics.invoke([DynWin32.i32(index)]).returnValue);
}

/** The rectangle that holds every display, in virtual-screen pixels. */
export function virtualScreen() {
  return {
    left: metricOf(VIRTUAL_SCREEN_LEFT),
    top: metricOf(VIRTUAL_SCREEN_TOP),
    width: metricOf(VIRTUAL_SCREEN_WIDTH),
    height: metricOf(VIRTUAL_SCREEN_HEIGHT)
  };
}
