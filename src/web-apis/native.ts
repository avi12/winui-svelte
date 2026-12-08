import { DynWin32, DynWin32Unsafe } from "@microsoft/dynwinrt/win32/unsafe";
import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import { addressOf, bind, bindDll, DWORD_BYTES, numberOf, pointerOf } from "#src/win32/win32-calls.js";

const INVALID_COLOR = 0xffffffff;
const BYTE_MASK = 0xff;
const GREEN_SHIFT = 8;
const BLUE_SHIFT = 16;
const GW_HWNDPREV = 3;
const DWMWA_CLOAKED = 14;
// A RECT is four 32-bit integers; a POINT is its first two.
const RECT_BYTES = 16;
const TOP_OFFSET = 4;
const RIGHT_OFFSET = 8;
const BOTTOM_OFFSET = 12;

/**
 * Reads a pixel of the screen with GDI, as it shows now.
 *
 * @returns A function from screen coordinates to the pixel's color, or nothing outside every screen.
 */
export function createScreenPixelReader() {
  const getDeviceContext = bind({
    dll: "user32.dll",
    entryPoint: "GetDC",
    parameters: ["pointer"],
    returnType: "pointer"
  });
  const releaseDeviceContext = bind({
    dll: "user32.dll",
    entryPoint: "ReleaseDC",
    parameters: ["pointer", "pointer"],
    returnType: "i32"
  });
  const getPixel = bind({
    dll: "gdi32.dll",
    entryPoint: "GetPixel",
    parameters: ["pointer", "i32", "i32"],
    returnType: "u32"
  });
  return ({ x, y }: {
    x: number;
    y: number;
  }) => {
    const screen = addressOf(getDeviceContext.invoke([pointerOf(null)]).returnValue);
    try {
      const pixelArguments = [DynWin32Unsafe.pointer(screen), DynWin32.i32(x), DynWin32.i32(y)];
      const color = numberOf(getPixel.invoke(pixelArguments).returnValue);
      const isInvalid = color === INVALID_COLOR;
      if (isInvalid) {
        return undefined;
      }

      return {
        red: color & BYTE_MASK,
        green: (color >> GREEN_SHIFT) & BYTE_MASK,
        blue: (color >> BLUE_SHIFT) & BYTE_MASK
      };
    } finally {
      releaseDeviceContext.invoke([pointerOf(null), DynWin32Unsafe.pointer(screen)]);
    }
  };
}

/**
 * The windows on the screen, for what covers a window: bound when called, with
 * one buffer for every read.
 *
 * @returns The stack's reads.
 */
export function createWindowStack() {
  const user32 = bindDll({
    dll: "user32.dll",
    functions: {
      window: ["GetWindow", ["pointer", "u32"], "pointer"],
      isVisible: ["IsWindowVisible", ["pointer"], "i32"],
      isIconic: ["IsIconic", ["pointer"], "i32"],
      rect: ["GetWindowRect", ["pointer", "pointer"], "i32"],
      toScreen: ["ClientToScreen", ["pointer", "pointer"], "i32"]
    }
  });
  const dwm = bindDll({
    dll: "dwmapi.dll",
    functions: {
      attribute: ["DwmGetWindowAttribute", ["pointer", "u32", "pointer", "u32"], "i32"]
    }
  });
  const memory = DynComRawMemory.allocate(RECT_BYTES, DWORD_BYTES);
  return {
    isShown(window: bigint) {
      const isOnScreen = user32.isVisible(window) !== 0 && user32.isIconic(window) === 0;
      if (!isOnScreen) {
        return false;
      }

      memory.writeBytes(0, Buffer.alloc(RECT_BYTES));
      const result = dwm.attribute(window, DWMWA_CLOAKED, memory, DWORD_BYTES);
      return result !== 0 || memory.readI32(0) === 0;
    },
    above: (window: bigint) => user32.window(window, GW_HWNDPREV),
    screenBox(window: bigint) {
      const isRead = user32.rect(window, memory) !== 0;
      if (!isRead) {
        return null;
      }

      const x = memory.readI32(0);
      const y = memory.readI32(TOP_OFFSET);
      return {
        x,
        y,
        width: memory.readI32(RIGHT_OFFSET) - x,
        height: memory.readI32(BOTTOM_OFFSET) - y
      };
    },
    clientOrigin(window: bigint) {
      memory.writeBytes(0, Buffer.alloc(RECT_BYTES));
      const isRead = user32.toScreen(window, memory) !== 0;
      return isRead ? {
        x: memory.readI32(0),
        y: memory.readI32(TOP_OFFSET)
      } : null;
    }
  };
}
