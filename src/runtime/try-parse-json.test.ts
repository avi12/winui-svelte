import assert from "node:assert/strict";
import { test } from "node:test";
import { tryParseJson } from "#src/runtime/try-parse-json.js";

test("JSON text is parsed, and empty or broken text gives undefined", () => {
  assert.deepEqual(tryParseJson("{\"a\":1}"), { a: 1 });
  assert.equal(tryParseJson(undefined), undefined);
  assert.equal(tryParseJson(""), undefined);
  assert.equal(tryParseJson("{"), undefined);
});
