import { briefAnswers } from "./brief-answers.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const KEPT_MILLISECONDS = 250;

test("an answer is kept for a moment, then asked again; nothing there is always asked again", context => {
  let now = 0;
  context.mock.method(performance, "now", () => now);
  const asked: string[] = [];
  const there = new Set(["here"]);
  const { answer, forget } = briefAnswers(file => {
    asked.push(file);
    return there.has(file) || undefined;
  });
  assert.deepEqual([answer("here"), answer("here")], [true, true]);
  assert.deepEqual(asked, ["here"]);

  there.delete("here");
  now = KEPT_MILLISECONDS;
  assert.deepEqual([answer("here"), answer("here")], [undefined, undefined]);
  assert.deepEqual(asked, ["here", "here", "here"]);

  there.add("here");
  answer("here");
  there.delete("here");
  forget();
  assert.equal(answer("here"), undefined);
});
