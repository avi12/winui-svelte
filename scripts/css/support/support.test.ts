import { classifyCss } from "./classify.ts";
import { Verdict } from "./probe.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("every CSS feature browsers have is taken, or refused with a reason written for it", () => {
  const open = classifyCss().filter(({ verdict }) => verdict === Verdict.UNEXPLAINED);
  assert.deepEqual(
    open.map(({ key, message }) => `${key}: ${message}`),
    [],
    "a new web-features release may bring some: support each, or write its reason in src/css/translate/unsupported"
  );
});
