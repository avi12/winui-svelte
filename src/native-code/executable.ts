import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import { bindDll, DWORD_BYTES, NO_ADDRESS, withMemory } from "#src/win32-calls.js";

// The package has no native callback, so a window procedure is a few bytes of x64 machine code. What
// writing one takes is here; each procedure's instructions stay with the module that needs it.

const PAGE_BYTES = 4096n;
const PAGE_ALIGNMENT = 16;
const COMMIT_AND_RESERVE = 0x3000;
const READ_WRITE = 0x04;
const EXECUTE_READ = 0x20;
const CURRENT_PROCESS = -1n;
const RELEASE = 0x8000;
const IMMEDIATE_BYTES = 8;
const X64_ARCHITECTURE = "x64";

function kernel32Calls() {
  return bindDll({
    dll: "kernel32.dll",
    functions: {
      allocate: ["VirtualAlloc", ["pointer", "i64", "u32", "u32"], "pointer"],
      release: ["VirtualFree", ["pointer", "i64", "u32"], "i32"],
      protect: ["VirtualProtect", ["pointer", "i64", "u32", "pointer"], "i32"],
      flush: ["FlushInstructionCache", ["i64", "pointer", "i64"], "i32"],
      moduleHandle: ["GetModuleHandleW", ["pointer"], "pointer"],
      procedureAddress: ["GetProcAddress", ["pointer", "pointer"], "pointer"]
    }
  });
}

/** Whether this process can run the machine code (x64 only). */
export function canRunMachineCode() {
  return process.arch === X64_ARCHITECTURE;
}

/** A 32-bit immediate operand. */
export function immediate32(value: number) {
  const bytes = Buffer.alloc(DWORD_BYTES);
  bytes.writeUInt32LE(value);
  return bytes;
}

/** A 64-bit immediate operand. */
export function immediate64(value: bigint) {
  const bytes = Buffer.alloc(IMMEDIATE_BYTES);
  bytes.writeBigUInt64LE(value);
  return bytes;
}

/** Instructions written as hexadecimal digits. */
export function hex(text: string) {
  return Buffer.from(text, "hex");
}

/** The address of a function that a loaded DLL exports by name. */
export function procedureAddress({ dll, name }: {
  readonly dll: string;
  readonly name: string;
}) {
  const kernel32 = kernel32Calls();
  const text = DynComRawMemory.allocate(name.length + 1, 1);
  try {
    text.writeBytes(0, Buffer.from(`${name}\0`, "ascii"));
    const address = kernel32.procedureAddress(kernel32.moduleHandle(dll), text);
    const isMissing = address === NO_ADDRESS;
    if (isMissing) {
      throw new Error(`${dll} does not export ${name}`);
    }

    return address;
  } finally {
    text.release();
  }
}

/**
 * Copies machine code (one page at most) into memory that is writable and then executable, never both;
 * `release` frees it once nothing calls it.
 */
export function loadMachineCode(code: Buffer) {
  const kernel32 = kernel32Calls();
  const address = kernel32.allocate(null, PAGE_BYTES, COMMIT_AND_RESERVE, READ_WRITE);
  function release() {
    kernel32.release(address, NO_ADDRESS, RELEASE);
  }

  DynComRawMemory.fromUnsafeAddress(address, PAGE_BYTES, PAGE_ALIGNMENT).writeBytes(0, code);
  const isExecutable = withMemory({
    size: DWORD_BYTES,
    alignment: DWORD_BYTES,
    use: previous => kernel32.protect(address, PAGE_BYTES, EXECUTE_READ, previous) !== 0
  });
  if (!isExecutable) {
    release();
    throw new Error("the machine code's memory could not be made executable");
  }

  kernel32.flush(CURRENT_PROCESS, address, PAGE_BYTES);
  return {
    address,
    release
  };
}
