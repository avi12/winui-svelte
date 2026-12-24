import { flattenNestedSelector } from "./nesting.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a nested selector stands for the parent's, with & or without", () => {
  for (const [parent, child, expected] of [
    [".a", ".b", ".a .b"],
    [".a", "> .b", ".a > .b"],
    [".a", "&:hover", ".a:hover"],
    [".a", ".dark &", ".dark .a"],
    [".a, .b", "& > .c", ".a > .c, .b > .c"],
    [".a[x=\"1,2\"]", ".b, .c", ".a[x=\"1,2\"] .b, .a[x=\"1,2\"] .c"]
  ] as const) {
    assert.equal(
      flattenNestedSelector({
      parent,
      child
    }), expected
    );
  }
});

test("& counts as the strongest of the parent's selectors", () => {
  assert.equal(
    flattenNestedSelector({
    parent: ".a, #one",
    child: "&:hover"
  }), ".a:hover:-winui-weight-1-1-0, #one:hover"
  );
  assert.equal(
    flattenNestedSelector({
    parent: "border, .a",
    child: "&::placeholder"
  }), "border:-winui-weight-0-1-1::placeholder, .a::placeholder"
  );
});

test("& that is not at the start, or is there twice, is any of the parent's selectors", () => {
  assert.equal(
    flattenNestedSelector({
    parent: ".a .b",
    child: ".dark &"
  }), ".dark :is(.a .b)"
  );
  assert.equal(
    flattenNestedSelector({
    parent: ".a, .b",
    child: "& + &"
  }), ":is(.a, .b) + :is(.a, .b)"
  );
});
