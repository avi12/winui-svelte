import { parseComplexSelector } from "#src/css/parse/selectors/complex-selector.js";
import { isSameSpecificity, specificityOf, weightOf, weightPseudoClass } from "./specificity.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

function countsOf(selector: string) {
  const parsed = parseComplexSelector(selector);
  assert.ok(parsed.isValid, selector);
  const { ids, classes, types } = specificityOf(parsed.compounds);
  return [ids, classes, types];
}

test("ids, classes and types are counted as Selectors Level 4 counts them", () => {
  for (const [selector, expected] of [
    ["*", [0, 0, 0]],
    ["border", [0, 0, 1]],
    ["border + *[a]", [0, 1, 1]],
    [".list > #one:hover", [1, 2, 0]],
    ["text-box::placeholder", [0, 0, 2]],
    [":where(#one, .a) .b", [0, 1, 0]],
    [":is(border, .a, #one)", [1, 0, 0]],
    [".a:not(.b, border)", [0, 2, 0]],
    [".a:has(> #one)", [1, 1, 0]],
    [".a:nth-child(2n + 1 of border, .b)", [0, 3, 0]]
  ] as const) {
    assert.deepEqual(countsOf(selector), expected, selector);
  }
});

test("a type never outweighs a class, nor a class an id", () => {
  const types = {
    ids: 0,
    classes: 0,
    types: 9
  };
  assert.ok(
    weightOf(types) < weightOf({
    ...types,
    classes: 1,
    types: 0
  })
  );
  assert.ok(
    weightOf({
    ...types,
    classes: 9
  }) < weightOf({
    ...types,
    ids: 1,
    types: 0
  })
  );
});

test("a weight pseudo-class stands for the specificity it was made of", () => {
  const specificity = {
    ids: 1,
    classes: 2,
    types: 3
  };
  const parsed = parseComplexSelector(`.wsc-1:hover${weightPseudoClass(specificity)}`);
  assert.ok(parsed.isValid);
  assert.ok(
    isSameSpecificity({
    first: specificityOf(parsed.compounds),
    second: specificity
  })
  );
});
