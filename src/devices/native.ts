import { DynWin32, DynWin32Unsafe } from "@microsoft/dynwinrt/win32/unsafe";
import { NULL_ADDRESS } from "#src/devices/printing/native.js";
import { addressOf, bind, DWORD_BYTES, I32, numberOf, POINTER, pointerOf, U32, withMemory } from "#src/win32/win32-calls.js";

export { shellPrint, windowsPrinterSource } from "#src/devices/printing/native.js";
export { windowsDisplayConfig } from "#src/devices/display/native.js";

const LAST_INPUT_BYTES = 8;

const DESKTOP_SWITCHDESKTOP = 0x100;

/**
 * Reads how long the session has had no input (`GetLastInputInfo` against
 * `GetTickCount`) and whether it is locked (`OpenInputDesktop` fails while the
 * secure desktop is up). Reads only; the functions are bound when this is
 * called.
 *
 * @returns `read()`, the idle milliseconds and the lock state.
 */
export function createIdleReader() {
  const getLastInput = bind({
    dll: "user32.dll",
    entryPoint: "GetLastInputInfo",
    parameters: [POINTER],
    returnType: I32
  });
  const getTickCount = bind({
    dll: "kernel32.dll",
    entryPoint: "GetTickCount",
    parameters: [],
    returnType: U32
  });
  const openInputDesktop = bind({
    dll: "user32.dll",
    entryPoint: "OpenInputDesktop",
    parameters: [U32, I32, U32],
    returnType: POINTER
  });
  const closeDesktop = bind({
    dll: "user32.dll",
    entryPoint: "CloseDesktop",
    parameters: [POINTER],
    returnType: I32
  });
  return function read() {
    return withMemory({
      size: LAST_INPUT_BYTES,
      alignment: DWORD_BYTES,
      use(info) {
        const header = Buffer.alloc(DWORD_BYTES);
        header.writeUInt32LE(LAST_INPUT_BYTES);
        info.writeBytes(0, header);
        getLastInput.invoke([pointerOf(info)]);
        const lastInput = info.readU32(DWORD_BYTES);
        const now = numberOf(getTickCount.invoke([]).returnValue);
        const opened = openInputDesktop.invoke([DynWin32.u32(0), DynWin32.i32(0), DynWin32.u32(DESKTOP_SWITCHDESKTOP)]);
        const desktop = addressOf(opened.returnValue);
        const isLocked = desktop === NULL_ADDRESS;
        if (!isLocked) {
          closeDesktop.invoke([DynWin32Unsafe.pointer(desktop)]);
        }

        return {
          idleMilliseconds: (now - lastInput) >>> 0,
          isLocked
        };
      }
    });
  };
}
