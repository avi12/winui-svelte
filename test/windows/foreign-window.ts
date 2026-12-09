import { bindDll, I32, POINTER, U32 } from "#src/win32/win32-calls.js";
import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";

// A plain Win32 window of the test's own process, as a Tauri or Electron app
// has one: off screen, never activated, its messages pumped on a timer.

const user32 = bindDll({
  dll: "user32.dll",
  functions: {
    createWindow: ["CreateWindowExW", [U32, POINTER, POINTER, U32, I32, I32, I32, I32, POINTER, POINTER, POINTER, POINTER], POINTER],
    setPosition: ["SetWindowPos", [POINTER, POINTER, I32, I32, I32, I32, U32], I32],
    getWindow: ["GetWindow", [POINTER, U32], POINTER],
    isWindow: ["IsWindow", [POINTER], I32],
    destroyWindow: ["DestroyWindow", [POINTER], I32],
    peekMessage: ["PeekMessageW", [POINTER, POINTER, U32, U32, U32], I32],
    dispatchMessage: ["DispatchMessageW", [POINTER], POINTER]
  }
});

const TOOL_WINDOW_NEVER_ACTIVATED = 0x08000080;
const VISIBLE_POPUP_CLIPPING_CHILDREN = 0x92000000;
const OFF_SCREEN = -32_000;
const MOVE_NEITHER_NOR_ACTIVATE = 0x0016;
const FIRST_CHILD = 5;
const PEEK_REMOVE = 1;
const MESSAGE_BYTES = 48;
const MESSAGE_ALIGNMENT = 8;
const PUMP_MILLISECONDS = 5;

export function createForeignWindow({ width, height }: {
  width: number;
  height: number;
}) {
  const hwnd = user32.createWindow(
    TOOL_WINDOW_NEVER_ACTIVATED, "STATIC", "foreign", VISIBLE_POPUP_CLIPPING_CHILDREN, OFF_SCREEN, OFF_SCREEN, width, height, null, null, null, null
  );
  const message = DynComRawMemory.allocate(MESSAGE_BYTES, MESSAGE_ALIGNMENT);
  const pump = setInterval(() => {
    while (user32.peekMessage(message, null, 0, 0, PEEK_REMOVE) !== 0) {
      user32.dispatchMessage(message);
    }
  }, PUMP_MILLISECONDS);
  return {
    hwnd,
    resize(size: {
      width: number;
      height: number;
    }) {
      user32.setPosition(hwnd, null, 0, 0, size.width, size.height, MOVE_NEITHER_NOR_ACTIVATE);
    },
    firstChild: () => user32.getWindow(hwnd, FIRST_CHILD),
    isAlive: () => user32.isWindow(hwnd) !== 0,
    destroy() {
      clearInterval(pump);
      user32.destroyWindow(hwnd);
      message.release();
    }
  };
}
