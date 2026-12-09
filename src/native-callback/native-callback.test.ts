import { createNativeCallback, I32, POINTER, U32 } from "./index.ts";
import { onUiError } from "#src/runtime/ui-errors.js";
import { bindDll } from "#src/win32/win32-calls.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

// Windows itself calls the pointers: CallWindowProcW and SendMessageW on this
// thread, EnumWindows, and CreateThread for a call from another thread. The one
// window is message-only: nothing is shown.

const user32 = bindDll({
  dll: "user32.dll",
  functions: {
    callWindowProc: ["CallWindowProcW", [POINTER, POINTER, U32, POINTER, POINTER], POINTER],
    enumWindows: ["EnumWindows", [POINTER, POINTER], I32],
    createWindow: ["CreateWindowExW", [U32, POINTER, POINTER, U32, I32, I32, I32, I32, POINTER, POINTER, POINTER, POINTER], POINTER],
    setWindowLong: ["SetWindowLongPtrW", [POINTER, I32, POINTER], POINTER],
    sendMessage: ["SendMessageW", [POINTER, U32, POINTER, POINTER], POINTER],
    destroyWindow: ["DestroyWindow", [POINTER], I32]
  }
});
const kernel32 = bindDll({
  dll: "kernel32.dll",
  functions: {
    createThread: ["CreateThread", [POINTER, POINTER, POINTER, POINTER, U32, POINTER], POINTER],
    closeHandle: ["CloseHandle", [POINTER], I32]
  }
});

const MESSAGE_ONLY_PARENT = 0xfffffffffffffffdn;
const WINDOW_PROCEDURE_INDEX = -4;
const USER_MESSAGE = 0x0400;
const ANSWER = 42n;
const THREAD_PARAMETER = 7n;
const FALLBACK = 5;
const DELIVERY_MILLISECONDS = 500;
const WINDOW_PROCEDURE = [POINTER, U32, POINTER, POINTER] as const;

function callAt(address: bigint) {
  return user32.callWindowProc(address, 1n, USER_MESSAGE, 2n, 3n);
}

test("a window procedure gets its arguments and answers Windows", () => {
  const seen: unknown[] = [];
  using callback = createNativeCallback({
    parameters: WINDOW_PROCEDURE,
    handle(...values) {
      seen.push(values);
      return ANSWER;
    }
  });
  assert.equal(callAt(callback.address), ANSWER);
  assert.deepEqual(seen, [[1n, USER_MESSAGE, 2n, 3n]]);

  callback.replace(() => -1);
  assert.equal(BigInt.asIntN(64, callAt(callback.address)), -1n, "the same pointer runs the new function");
});

test("a window's messages reach a JavaScript window procedure", () => {
  const hwnd = user32.createWindow(0, "STATIC", null, 0, 0, 0, 0, 0, MESSAGE_ONLY_PARENT, null, null, null);
  using callback = createNativeCallback({
    parameters: WINDOW_PROCEDURE,
    handle: (_window, message, wParameter) => message === USER_MESSAGE ? wParameter + 1n : 0n
  });
  const original = user32.setWindowLong(hwnd, WINDOW_PROCEDURE_INDEX, callback.address);
  try {
    assert.equal(user32.sendMessage(hwnd, USER_MESSAGE, ANSWER, null), ANSWER + 1n);
  } finally {
    user32.setWindowLong(hwnd, WINDOW_PROCEDURE_INDEX, original);
    user32.destroyWindow(hwnd);
  }
});

test("EnumWindows calls until the function says stop", () => {
  let calls = 0;
  using callback = createNativeCallback({
    parameters: [POINTER, POINTER],
    handle() {
      calls += 1;
      return false;
    }
  });
  user32.enumWindows(callback.address, null);
  assert.equal(calls, 1);
});

test("a throwing function is reported and Windows gets the fallback", () => {
  const reports: unknown[] = [];
  const stop = onUiError(({ error }) => reports.push(error));
  using callback = createNativeCallback({
    parameters: [],
    handle() {
      throw new Error("refused");
    },
    fallback: FALLBACK
  });
  try {
    assert.equal(callAt(callback.address), BigInt(FALLBACK));
    assert.equal(reports.length, 1);
  } finally {
    stop();
  }
});

test("a call from another thread is delivered to this one", async () => {
  const received = Promise.withResolvers<bigint>();
  using callback = createNativeCallback({
    parameters: [POINTER],
    handle: parameter => received.resolve(parameter)
  });
  const thread = kernel32.createThread(null, null, callback.address, THREAD_PARAMETER, 0, null);
  // The delivery does not keep the loop alive by itself
  const deadline = delay(DELIVERY_MILLISECONDS, "never");
  assert.equal(await Promise.race([received.promise, deadline]), THREAD_PARAMETER);
  kernel32.closeHandle(thread);
});

test("released pointers are free again and answer nothing", () => {
  const first = createNativeCallback({
    parameters: [],
    handle: () => ANSWER
  });
  first.release();
  first.release();
  assert.equal(callAt(first.address), 0n);
  assert.throws(() => createNativeCallback({
    parameters: Array.from({ length: 9 }, () => POINTER),
    handle: () => 0
  }), RangeError);
});

test("an edit hot swaps the function behind a registered pointer", async () => {
  const harness = await startSwapHarness("native-callback");
  const moduleOf = (answer: number) => `export const answer = () => ${answer};\n`;
  // The module gets the callback handed in: an app imports the package, which the runner leaves to Node
  const entryCode = `
    import { answer } from "./answer.js";
    export function use(callback) {
      callback.replace(answer);
      import.meta.hot.accept("./answer.js", next => callback.replace(next.answer));
    }
  `;
  using callback = createNativeCallback({
    parameters: [],
    handle: () => 0
  });
  try {
    const answerFile = harness.write({
      name: "answer.js",
      code: moduleOf(1)
    });
    const entry = harness.write({
      name: "entry.js",
      code: entryCode
    });
    const { use } = await harness.runner.import(entry);
    use(callback);
    await harness.settle();
    assert.equal(callAt(callback.address), 1n);
    await harness.edit({
      file: answerFile,
      code: moduleOf(2)
    });
    assert.equal(callAt(callback.address), 2n);
  } finally {
    await harness.close();
  }
});
