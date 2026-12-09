import { hex, loadMachineCode } from "./executable.ts";
import { bindDll, DWORD_BYTES, withMemory } from "#src/win32/win32-calls.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const INFORMATION_BYTES = 48;
const OFFSET_STATE = 32;
const OFFSET_PROTECT = 36;
const EXECUTE_READ = 0x20;
const MEMORY_FREE = 0x10000;
const ANSWER = 42;
// `mov eax, 42; ret`.
const RETURN_ANSWER = "b82a000000c3";

const kernel32 = bindDll({
  dll: "kernel32.dll",
  functions: {
    query: ["VirtualQuery", ["pointer", "pointer", "i64"], "pointer"]
  }
});
const user32 = bindDll({
  dll: "user32.dll",
  functions: {
    call: ["CallWindowProcW", ["pointer", "pointer", "u32", "i64", "i64"], "pointer"]
  }
});

function regionAt(address: bigint) {
  return withMemory({
    size: INFORMATION_BYTES,
    alignment: DWORD_BYTES,
    use(information) {
      kernel32.query(address, information, BigInt(INFORMATION_BYTES));
      return {
        state: information.readU32(OFFSET_STATE),
        protect: information.readU32(OFFSET_PROTECT)
      };
    }
  });
}

test("machine code runs from memory that is not writable, and release frees it", {
  skip: process.arch !== "x64"
}, () => {
  const code = loadMachineCode(hex(RETURN_ANSWER));
  assert.equal(regionAt(code.address).protect, EXECUTE_READ);
  assert.equal(user32.call(code.address, null, 0, 0n, 0n), BigInt(ANSWER));
  code.release();
  assert.equal(regionAt(code.address).state, MEMORY_FREE);
});
