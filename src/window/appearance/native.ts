import { DynWin32, DynWin32Unsafe } from "@microsoft/dynwinrt/win32/unsafe";
import { bind, I32, I64, numberOf, POINTER, pointerOf, U32, withMemory } from "#src/win32/win32-calls.js";
import { changeExtendedStyles, ExtendedStyle, UNSIGNED_BITS } from "#src/window/placement/native.js";

const WDA_NONE = 0;

const WDA_EXCLUDEFROMCAPTURE = 0x11;

const LWA_ALPHA = 2;

const OPAQUE = 255;

const NO_COLOR_KEY = 0;

const REDRAW = 1;

const DISPLAY_AFFINITY_BYTES = 4;

const DISPLAY_AFFINITY_ALIGNMENT = 4;

const RECT_BYTES = 16;

const RECT_LEFT_OFFSET = 0;

const RECT_TOP_OFFSET = 4;

const RECT_RIGHT_OFFSET = 8;

const RECT_BOTTOM_OFFSET = 12;

const RECT_ALIGNMENT = 4;

const setWindowDisplayAffinity = bind({
  dll: "user32.dll",
  entryPoint: "SetWindowDisplayAffinity",
  parameters: ["handle", U32],
  returnType: I32
});

const getWindowDisplayAffinity = bind({
  dll: "user32.dll",
  entryPoint: "GetWindowDisplayAffinity",
  parameters: ["handle", POINTER],
  returnType: I32
});

const setLayeredWindowAttributes = bind({
  dll: "user32.dll",
  entryPoint: "SetLayeredWindowAttributes",
  parameters: ["handle", U32, U32, U32],
  returnType: I32
});

const createRoundRectRegion = bind({
  dll: "gdi32.dll",
  entryPoint: "CreateRoundRectRgn",
  parameters: [I32, I32, I32, I32, I32, I32],
  returnType: I64
});

const setWindowRegion = bind({
  dll: "user32.dll",
  entryPoint: "SetWindowRgn",
  parameters: ["handle", POINTER, I32],
  returnType: I32
});

const getWindowRegionBox = bind({
  dll: "user32.dll",
  entryPoint: "GetWindowRgnBox",
  parameters: ["handle", POINTER],
  returnType: I32
});

/**
 * Keeps the window `hwnd` out of screenshots, screen recordings and screen
 * sharing (it shows as black or not at all there), or puts it back in.
 */
export function excludeFromCapture({ hwnd, isExcluded }: {
  hwnd: bigint;
  isExcluded: boolean;
}) {
  const affinity = isExcluded ? WDA_EXCLUDEFROMCAPTURE : WDA_NONE;
  setWindowDisplayAffinity.invoke([DynWin32.handle(hwnd), DynWin32.u32(affinity)]);
}

/** Whether the window `hwnd` is kept out of screen capture. */
export function isExcludedFromCapture(hwnd: bigint) {
  return withMemory({
    size: DISPLAY_AFFINITY_BYTES,
    alignment: DISPLAY_AFFINITY_ALIGNMENT,
    use(memory) {
      getWindowDisplayAffinity.invoke([DynWin32.handle(hwnd), pointerOf(memory)]);
      return memory.readU32(0) === WDA_EXCLUDEFROMCAPTURE;
    }
  });
}

/**
 * Makes the window `hwnd` a layered window that is fully opaque: what a
 * click-through window needs, since the transparent style lets clicks pass
 * only for a layered window.
 */
export function makeLayeredOpaque(hwnd: bigint) {
  changeExtendedStyles({
    hwnd,
    styles: ExtendedStyle.layered,
    isOn: true
  });
  setLayeredWindowAttributes.invoke([
    DynWin32.handle(hwnd),
    DynWin32.u32(NO_COLOR_KEY),
    DynWin32.u32(OPAQUE),
    DynWin32.u32(LWA_ALPHA)
  ]);
}

/**
 * Clips the window `hwnd` to a rounded rectangle of `width` by `height` device
 * pixels with corners of `radius`, `x` and `y` in from its top left (0 when
 * left out); what is outside shows the desktop and takes no clicks. The edge
 * is not anti-aliased.
 */
export function clipToRoundedRectangle({ hwnd, x = 0, y = 0, width, height, radius }: {
  hwnd: bigint;
  x?: number;
  y?: number;
  width: number;
  height: number;
  radius: number;
}) {
  const diameter = radius * 2;
  // A round rectangle leaves out its right and bottom edges: one more pixel
  // each way covers them, unless nothing is to show at all
  const isEmpty = width <= 0 || height <= 0;
  const edge = isEmpty ? 0 : 1;
  const created = createRoundRectRegion.invoke([
    DynWin32.i32(x),
    DynWin32.i32(y),
    DynWin32.i32(x + Math.max(width, 0) + edge),
    DynWin32.i32(y + Math.max(height, 0) + edge),
    DynWin32.i32(diameter),
    DynWin32.i32(diameter)
  ]).returnValue;
  const isCreated = created !== null;
  if (!isCreated) {
    return;
  }

  // The system owns the region once it is set.
  const region = DynWin32Unsafe.pointer(BigInt.asUintN(UNSIGNED_BITS, DynWin32.toBigint(created)));
  setWindowRegion.invoke([DynWin32.handle(hwnd), region, DynWin32.i32(REDRAW)]);
}

const MARGINS_BYTES = 16;

const MARGINS_ALIGNMENT = 4;

const WHOLE_WINDOW_MARGIN = -1;

const NO_MARGIN = 0;

const DWMWA_WINDOW_CORNER_PREFERENCE = 33;

const DWMWCP_DEFAULT = 0;

const DWMWCP_DONOTROUND = 1;

const PREFERENCE_BYTES = 4;

const PREFERENCE_ALIGNMENT = 4;

const extendFrameIntoClientArea = bind({
  dll: "dwmapi.dll",
  entryPoint: "DwmExtendFrameIntoClientArea",
  parameters: ["handle", POINTER],
  returnType: I32
});

const setWindowAttribute = bind({
  dll: "dwmapi.dll",
  entryPoint: "DwmSetWindowAttribute",
  parameters: ["handle", U32, POINTER, U32],
  returnType: I32
});

/**
 * Lets the window manager draw the whole window `hwnd` as its frame
 * (`DwmExtendFrameIntoClientArea` with every margin -1), or takes that away.
 * Without it the window's own surface is opaque, and the pixels a transparent
 * backdrop leaves clear show black instead of the desktop; with it they are
 * clear.
 */
export function extendFrameIntoWholeWindow({ hwnd, isExtended }: {
  hwnd: bigint;
  isExtended: boolean;
}) {
  const margin = isExtended ? WHOLE_WINDOW_MARGIN : NO_MARGIN;
  withMemory({
    size: MARGINS_BYTES,
    alignment: MARGINS_ALIGNMENT,
    use(memory) {
      memory.writeBytes(0, Buffer.from(new Int32Array([margin, margin, margin, margin]).buffer));
      return extendFrameIntoClientArea.invoke([DynWin32.handle(hwnd), pointerOf(memory)]);
    }
  });
}

/**
 * Tells the window manager whether to round the corners of the window `hwnd`
 * and draw the shadow and outline that go with them (Windows 11; the default
 * rounds them). A window that is see-through right to its edges wants them
 * square and bare.
 */
export function setRoundedCorners({ hwnd, isRounded }: {
  hwnd: bigint;
  isRounded: boolean;
}) {
  const preference = isRounded ? DWMWCP_DEFAULT : DWMWCP_DONOTROUND;
  withMemory({
    size: PREFERENCE_BYTES,
    alignment: PREFERENCE_ALIGNMENT,
    use(memory) {
      memory.writeBytes(0, Buffer.from(new Int32Array([preference]).buffer));
      return setWindowAttribute.invoke([
        DynWin32.handle(hwnd),
        DynWin32.u32(DWMWA_WINDOW_CORNER_PREFERENCE),
        pointerOf(memory),
        DynWin32.u32(PREFERENCE_BYTES)
      ]);
    }
  });
}

/**
 * Takes the clip of `clipToRoundedRectangle` away: the window is whole again.
 * Not for a window with a transparent backdrop, which then draws nothing until
 * it is clipped again: clip that one to its whole size (`radius` 0) instead.
 */
export function clearWindowClip(hwnd: bigint) {
  setWindowRegion.invoke([DynWin32.handle(hwnd), DynWin32Unsafe.pointer(null), DynWin32.i32(REDRAW)]);
}

/** The size of the window `hwnd`'s clip in device pixels; null when it has none. */
export function clipSizeOf(hwnd: bigint) {
  return withMemory({
    size: RECT_BYTES,
    alignment: RECT_ALIGNMENT,
    use(memory) {
      const kind = numberOf(getWindowRegionBox.invoke([DynWin32.handle(hwnd), pointerOf(memory)]).returnValue);
      const isClipped = kind > 0;
      if (!isClipped) {
        return null;
      }

      return {
        width: memory.readI32(RECT_RIGHT_OFFSET) - memory.readI32(RECT_LEFT_OFFSET),
        height: memory.readI32(RECT_BOTTOM_OFFSET) - memory.readI32(RECT_TOP_OFFSET)
      };
    }
  });
}
