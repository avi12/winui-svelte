import { changeExtendedStyles, ExtendedStyle, virtualScreen } from "#src/window/native.js";

// Clear of every display, however they are arranged: left of the rectangle
// that holds them all.
const CLEARANCE = 2000;

/**
 * Where a window of `size` sits so that no display shows any of it: left of
 * the virtual screen, which no monitor extends past.
 */
export function backgroundPlacement(size: {
  width: number;
  height: number;
}) {
  const screen = virtualScreen();
  return {
    x: screen.left - size.width - CLEARANCE,
    y: screen.top,
    width: size.width,
    height: size.height
  };
}

/**
 * Takes the window `hwnd` out of the user's way: it can never be activated
 * by a click and has no taskbar button or Alt+Tab entry. Call it before the
 * first show.
 */
export function keepInBackground(hwnd: bigint) {
  changeExtendedStyles({
    hwnd,
    styles: ExtendedStyle.toolWindow | ExtendedStyle.noActivate,
    isOn: true
  });
}
