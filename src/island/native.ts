// The Win32 side of an island. XAML takes only a window of its own thread
// (RPC_E_WRONG_THREAD) and refuses one already inside another process's window
// (E_ACCESSDENIED), while a host is usually another thread or process. So the
// island goes into a window made here, which is moved into the host's only
// after XAML has it, and kept to the host's size by an event hook.
import { createNativeCallback } from "#src/native-callback/index.js";
import { bindDll, I32, POINTER, U32, withMemory } from "#src/win32/win32-calls.js";

const user32 = bindDll({
  dll: "user32.dll",
  functions: {
    createWindow: ["CreateWindowExW", [U32, POINTER, POINTER, U32, I32, I32, I32, I32, POINTER, POINTER, POINTER, POINTER], POINTER],
    destroyWindow: ["DestroyWindow", [POINTER], I32],
    setParent: ["SetParent", [POINTER, POINTER], POINTER],
    setStyle: ["SetWindowLongPtrW", [POINTER, I32, POINTER], POINTER],
    setPosition: ["SetWindowPos", [POINTER, POINTER, I32, I32, I32, I32, U32], I32],
    getClientRect: ["GetClientRect", [POINTER, POINTER], I32],
    getThreadAndProcess: ["GetWindowThreadProcessId", [POINTER, POINTER], U32],
    setHook: ["SetWinEventHook", [U32, U32, POINTER, POINTER, U32, U32, U32], POINTER],
    unhook: ["UnhookWinEvent", [POINTER], I32]
  }
});

// WS_POPUP: not shown until it is inside the host
const DETACHED_STYLE = 0x80000000;
// WS_CHILD, WS_VISIBLE, WS_CLIPCHILDREN, WS_CLIPSIBLINGS and SS_NOTIFY (a
// static without it lets the pointer through)
const CHILD_STYLE = 0x56000100n;
const STYLE_INDEX = -16;
// SWP_NOZORDER and SWP_NOACTIVATE
const KEEP_ORDER_AND_FOCUS = 0x0014;
const HostEvent = {
  DESTROY: 0x8001,
  LOCATION_CHANGE: 0x800b
} as const;
const WINDOW_OBJECT = 0;
const RECT_BYTES = 16;
const RECT_ALIGNMENT = 4;
const RECT_RIGHT_OFFSET = 8;
const RECT_BOTTOM_OFFSET = 12;

/** A rectangle of the host window's client area, in physical pixels. */
export interface IslandBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function clientBoundsOf(hwnd: bigint) {
  return withMemory({
    size: RECT_BYTES,
    alignment: RECT_ALIGNMENT,
    use(rect) {
      user32.getClientRect(hwnd, rect);
      const bytes = Buffer.from(rect.readBytes(0, RECT_BYTES));
      return {
        x: 0,
        y: 0,
        width: bytes.readInt32LE(RECT_RIGHT_OFFSET),
        height: bytes.readInt32LE(RECT_BOTTOM_OFFSET)
      };
    }
  });
}

/**
 * Makes the window the island goes into; `embed` moves it into the host's once
 * XAML has it. `onHostDestroyed` runs when the host's window goes, which takes
 * this one with it.
 */
export function createIslandWindow({ host, bounds, onHostDestroyed }: {
  readonly host: bigint;
  readonly bounds: IslandBounds | undefined;
  readonly onHostDestroyed: () => void;
}) {
  const hwnd = user32.createWindow(0, "STATIC", null, DETACHED_STYLE, 0, 0, 0, 0, null, null, null, null);
  let isFollowing = bounds === undefined;

  function place({ x, y, width, height }: IslandBounds) {
    user32.setPosition(hwnd, null, x, y, width, height, KEEP_ORDER_AND_FOCUS);
  }

  const watcher = createNativeCallback({
    parameters: [POINTER, U32, POINTER, I32, I32, U32, U32],
    handle(_hook, event, window, object) {
      const isHost = window === host && object === WINDOW_OBJECT;
      if (!isHost) {
        return;
      }

      const isDestroyed = event === HostEvent.DESTROY;
      if (isDestroyed) {
        onHostDestroyed();
        return;
      }

      const isResize = event === HostEvent.LOCATION_CHANGE && isFollowing;
      if (isResize) {
        place(clientBoundsOf(host));
      }
    }
  });
  const processId = withMemory({
    size: RECT_ALIGNMENT,
    alignment: RECT_ALIGNMENT,
    use(memory) {
      user32.getThreadAndProcess(host, memory);
      return Buffer.from(memory.readBytes(0, RECT_ALIGNMENT)).readUInt32LE(0);
    }
  });
  // Out of context (flags 0): delivered here, by this thread's message loop
  const hook = user32.setHook(HostEvent.DESTROY, HostEvent.LOCATION_CHANGE, null, watcher.address, processId, 0, 0);

  return {
    hwnd,
    embed() {
      user32.setStyle(hwnd, STYLE_INDEX, CHILD_STYLE);
      const isRefused = user32.setParent(hwnd, host) === 0n;
      if (isRefused) {
        throw new Error(`nothing can be put inside window ${host}: it is gone or belongs to a more privileged process`);
      }

      place(bounds ?? clientBoundsOf(host));
    },
    moveAndResize(next: IslandBounds) {
      isFollowing = false;
      place(next);
    },
    destroy() {
      user32.unhook(hook);
      watcher.release();
      user32.destroyWindow(hwnd);
    }
  };
}
