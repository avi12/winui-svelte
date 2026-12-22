import { addMessageHook, runMessageHooks } from "./message-hooks.ts";
import { onUiError } from "#src/runtime/ui-errors.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const MESSAGE = {
  hwnd: 0n,
  id: 0x312,
  wParam: 7n,
  lParam: 0n
};

test("a hook handles a message, the later hooks are not asked, and removing it ends that", () => {
  const asked: string[] = [];
  const removeFirst = addMessageHook(() => {
    asked.push("first");
    return true;
  });
  const removeSecond = addMessageHook(() => {
    asked.push("second");
    return false;
  });
  assert.equal(runMessageHooks(MESSAGE), true);
  assert.deepEqual(asked, ["first"]);
  removeFirst();
  assert.equal(runMessageHooks(MESSAGE), false);
  assert.deepEqual(asked, ["first", "second"]);
  removeSecond();
  assert.equal(runMessageHooks(MESSAGE), false);
  assert.deepEqual(asked, ["first", "second"]);
});

test("a hook that throws is reported, and the message goes on to the next hook", context => {
  context.mock.method(process.stderr, "write", () => true);
  const reports: unknown[] = [];
  const stopListening = onUiError(({ error, origin }) => reports.push([String(error), origin]));
  const removeBroken = addMessageHook(() => {
    throw new Error("broken");
  });
  const removeNext = addMessageHook(() => true);
  assert.equal(runMessageHooks(MESSAGE), true);
  assert.deepEqual(reports, [["Error: broken", "a message hook"]]);
  removeBroken();
  removeNext();
  stopListening();
});
