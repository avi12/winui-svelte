import { DynWin32 } from "@microsoft/dynwinrt/win32/unsafe";
import { bind, I32, I64, U32 } from "#src/win32/win32-calls.js";

export const setWindowLongPointer = bind({
  dll: "user32.dll",
  entryPoint: "SetWindowLongPtrW",
  parameters: ["handle", I32, I64],
  returnType: I64
});

const EXTENDED_STYLE_INDEX = -20;

const STYLE_INDEX = -16;

const NO_STYLES = 0n;

export const UNSIGNED_BITS = 64;

const getWindowLongPointer = bind({
  dll: "user32.dll",
  entryPoint: "GetWindowLongPtrW",
  parameters: ["handle", I32],
  returnType: I64
});

/**
 * The extended window style bits the window chrome sets (`WS_EX_*`): a tool
 * window has no taskbar button or Alt+Tab entry, a no-activate window is never
 * activated by a click, a transparent layered window lets clicks through, and
 * a topmost window stays above the windows that are not.
 */
export const ExtendedStyle = {
  toolWindow: 0x80n,
  topmost: 0x8n,
  noActivate: 0x08000000n,
  transparent: 0x20n,
  layered: 0x80000n
} as const;

/**
 * The window style bits (`WS_*`) of the frame: `dialogFrame` is the 3 pixel
 * frame (white, in the light theme) that a window keeps after WinUI's
 * presenter has taken its border and title bar away.
 */
export const WindowStyle = { dialogFrame: 0x400000n } as const;

function styleBitsOf({ hwnd, index }: {
  hwnd: bigint;
  index: number;
}) {
  const current = getWindowLongPointer.invoke([DynWin32.handle(hwnd), DynWin32.i32(index)]).returnValue;
  return current === null ? NO_STYLES : DynWin32.toBigint(current);
}

function changeStyleBits({ hwnd, index, styles, isOn }: {
  hwnd: bigint;
  index: number;
  styles: bigint;
  isOn: boolean;
}) {
  const held = styleBitsOf({
    hwnd,
    index
  });
  const changed = isOn ? held | styles : BigInt.asUintN(UNSIGNED_BITS, held & ~styles);
  setWindowLongPointer.invoke([DynWin32.handle(hwnd), DynWin32.i32(index), DynWin32.i64(changed)]);
}

/** Whether the window `hwnd` has every extended style bit of `styles` on. */
export function hasExtendedStyles({ hwnd, styles }: {
  hwnd: bigint;
  styles: bigint;
}) {
  return (styleBitsOf({
    hwnd,
    index: EXTENDED_STYLE_INDEX
  }) & styles) === styles;
}

/** Turns the extended window style bits `styles` of the window `hwnd` on or off, keeping the rest. */
export function changeExtendedStyles({ hwnd, styles, isOn }: {
  hwnd: bigint;
  styles: bigint;
  isOn: boolean;
}) {
  changeStyleBits({
    hwnd,
    index: EXTENDED_STYLE_INDEX,
    styles,
    isOn
  });
}

const setWindowPosition = bind({
  dll: "user32.dll",
  entryPoint: "SetWindowPos",
  parameters: ["handle", "handle", I32, I32, I32, I32, U32],
  returnType: I32
});

const SWP_NOSIZE = 0x0001;

const SWP_NOMOVE = 0x0002;

const SWP_NOZORDER = 0x0004;

const SWP_NOACTIVATE = 0x0010;

const SWP_FRAMECHANGED = 0x0020;

const FRAME_CHANGED_FLAGS = SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED;

const NO_WINDOW_ABOVE = 0n;

const HWND_TOPMOST = 0xFFFFFFFFFFFFFFFFn;

const KEEP_BOUNDS_AND_FOCUS_FLAGS = SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE;

/**
 * Puts the window `hwnd` in the topmost band (the topmost extended style and
 * the z-order together), without moving, sizing or activating it. WinUI's
 * `IsAlwaysOnTop` set while the window is hidden leaves it out of that band.
 */
export function placeTopmost(hwnd: bigint) {
  setWindowPosition.invoke([
    DynWin32.handle(hwnd),
    DynWin32.handle(HWND_TOPMOST),
    DynWin32.i32(0),
    DynWin32.i32(0),
    DynWin32.i32(0),
    DynWin32.i32(0),
    DynWin32.u32(KEEP_BOUNDS_AND_FOCUS_FLAGS)
  ]);
}

/**
 * Puts the window `hwnd` just under the window `above` in the z-order, without
 * moving, sizing or activating it. A topmost `above` is left alone: a window
 * placed under one joins the topmost band, and no plain window covers it anyway.
 */
export function placeUnder({ hwnd, above }: {
  hwnd: bigint;
  above: bigint;
}) {
  const isAboveTopmost = hasExtendedStyles({
    hwnd: above,
    styles: ExtendedStyle.topmost
  });
  if (isAboveTopmost) {
    return;
  }

  setWindowPosition.invoke([
    DynWin32.handle(hwnd),
    DynWin32.handle(above),
    DynWin32.i32(0),
    DynWin32.i32(0),
    DynWin32.i32(0),
    DynWin32.i32(0),
    DynWin32.u32(KEEP_BOUNDS_AND_FOCUS_FLAGS)
  ]);
}

/**
 * Turns the window style bits `styles` (`WindowStyle`) of the window `hwnd` on
 * or off and has Windows draw the frame again, so the client area follows.
 */
export function changeStyles({ hwnd, styles, isOn }: {
  hwnd: bigint;
  styles: bigint;
  isOn: boolean;
}) {
  changeStyleBits({
    hwnd,
    index: STYLE_INDEX,
    styles,
    isOn
  });
  setWindowPosition.invoke([
    DynWin32.handle(hwnd),
    DynWin32.handle(NO_WINDOW_ABOVE),
    DynWin32.i32(0),
    DynWin32.i32(0),
    DynWin32.i32(0),
    DynWin32.i32(0),
    DynWin32.u32(FRAME_CHANGED_FLAGS)
  ]);
}
