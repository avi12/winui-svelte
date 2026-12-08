import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import { bind, bindDll, DWORD_BYTES, I32, I64, POINTER, pointerOf, U32, withMemory } from "#src/win32/win32-calls.js";
import type { TrayWorkArea } from "#src/tray/native-types.js";

export const OFFSET_SIZE = 0;

export const POINT_BYTES = 8;

const POINT_SHIFT = 32n;

const POINT_MASK = 0xFFFFFFFFn;

const MONITOR_INFO_SIZE = 40;

const MONITOR_WORK_OFFSET = 20;

const MONITOR_WORK_RIGHT = 8;

const MONITOR_WORK_BOTTOM = 12;

const MONITOR_DEFAULT_TO_NEAREST = 2;

/**
 * Starts reading the cursor position, read only: the reader gives screen
 * pixels. The data transfer's `drag` event is made from it, because WinUI has
 * no such event.
 */
export function createCursorReader() {
  const getCursorPosition = bind({
    dll: "user32.dll",
    entryPoint: "GetCursorPos",
    parameters: [POINTER],
    returnType: I32
  });
  const point = DynComRawMemory.allocate(POINT_BYTES, DWORD_BYTES);
  return () => {
    getCursorPosition.invoke([pointerOf(point)]);
    return {
      x: point.readI32(0),
      y: point.readI32(DWORD_BYTES)
    };
  };
}

/** A point packed into one 64-bit argument. */
export function packPoint({ x, y }: {
  x: number;
  y: number;
}) {
  return (BigInt(y) << POINT_SHIFT) | (BigInt(x) & POINT_MASK);
}

/**
 * The Win32 call behind `workAreaAt`, bound when this is called; apart from
 * `createTrayNative`, so a tray with no window to place does not bundle it.
 */
export function createWorkAreaReader() {
  const { monitorFromPoint, monitorInfo } = bindDll({
    dll: "user32.dll",
    functions: {
      monitorFromPoint: ["MonitorFromPoint", [I64, U32], POINTER],
      monitorInfo: ["GetMonitorInfoW", [POINTER, POINTER], I32]
    }
  });
  const reader: TrayWorkArea = {
    workAreaAt(point) {
      const monitor = monitorFromPoint(packPoint(point), MONITOR_DEFAULT_TO_NEAREST);
      return withMemory({
        size: MONITOR_INFO_SIZE,
        alignment: DWORD_BYTES,
        use(info) {
          info.writeU32(OFFSET_SIZE, MONITOR_INFO_SIZE);
          monitorInfo(monitor, info);
          return {
            left: info.readI32(MONITOR_WORK_OFFSET),
            top: info.readI32(MONITOR_WORK_OFFSET + DWORD_BYTES),
            right: info.readI32(MONITOR_WORK_OFFSET + MONITOR_WORK_RIGHT),
            bottom: info.readI32(MONITOR_WORK_OFFSET + MONITOR_WORK_BOTTOM)
          };
        }
      });
    }
  };
  return reader;
}
