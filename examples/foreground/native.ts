import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import { bindDll, I32, POINTER, U32, WIDE_CHAR_BYTES } from "#src/win32/win32-calls.js";

// The name of the desktop this thread's windows belong to: the foreground
// test brings windows to the front only on a desktop of its own
// (scripts/desktop/run-on-desktop.ps1), never on the person's.

const UOI_NAME = 2;
const NAME_CHARS = 256;

/** The name of this thread's desktop (`Default` for the person's). */
export function threadDesktopName() {
  const calls = bindDll({
    dll: "user32.dll",
    functions: {
      threadDesktop: ["GetThreadDesktop", [U32], POINTER],
      objectInformation: ["GetUserObjectInformationW", [POINTER, I32, POINTER, U32, POINTER], I32]
    }
  });
  const kernel32 = bindDll({
    dll: "kernel32.dll",
    functions: {
      currentThread: ["GetCurrentThreadId", [], U32]
    }
  });
  const buffer = DynComRawMemory.allocate(NAME_CHARS * WIDE_CHAR_BYTES, WIDE_CHAR_BYTES);
  calls.objectInformation(calls.threadDesktop(kernel32.currentThread()), UOI_NAME, buffer, NAME_CHARS * WIDE_CHAR_BYTES, null);
  return buffer.readBytes(0, NAME_CHARS * WIDE_CHAR_BYTES).toString("utf16le").split("\0")[0] ?? "";
}
