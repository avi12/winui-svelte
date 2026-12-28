import { requireFrameworkElement } from "./element-guard.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a value that is not an element throws a TypeError naming what applies", () => {
  assert.throws(() => requireFrameworkElement({
    value: {},
    applies: "overflow: hidden applies"
  }), new TypeError("overflow: hidden applies to a FrameworkElement"));
});

test("an element is returned as it is", () => {
  const element = {
    transformToVisual() {},
    onLayoutUpdated() {},
    onLoaded() {},
    onUnloaded() {}
  };
  const result = requireFrameworkElement({
    value: element,
    applies: "x applies"
  });
  assert.equal(result, element);
});
