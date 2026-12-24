import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function outlineOf(declarations: string) {
  const result = lower({
    elementType: "button",
    declarations
  });
  assert.deepEqual(result.errors, [], declarations);
  return {
    ring: new Map(result.setters),
    warnings: result.warnings.length
  };
}

test("thin, medium and thick are CSS's 1px, 3px and 5px", () => {
  const widths = ["thin", "medium", "thick"].map(width => outlineOf(`outline-width: ${width}`).ring.get("FocusVisualPrimaryThickness"));
  assert.deepEqual(widths, ["1,1,1,1", "3,3,3,3", "5,5,5,5"]);
});

test("an outline with no style is no outline, as in CSS, and says so", () => {
  for (const value of ["thick", "transparent", "2px red"]) {
    const { ring, warnings } = outlineOf(`outline: ${value}`);
    assert.equal(ring.get("FocusVisualPrimaryThickness"), "0,0,0,0", value);
    assert.equal(warnings, 1, value);
  }
});

test("currentColor is the element's own color, and auto the ring's", () => {
  assert.equal(outlineOf("color: red; outline: 2px solid currentColor").ring.get("FocusVisualPrimaryBrush"), "#FF0000");
  assert.equal(outlineOf("outline: 2px solid; outline-color: auto").ring.has("FocusVisualPrimaryBrush"), false);
});

test("a line WinUI cannot draw is an error in the longhand too", () => {
  for (const declarations of ["outline: 2px dashed red", "outline-style: dotted"]) {
    assert.match(
      lower({
      elementType: "button",
      declarations
    }).errors.join(), /has no WinUI meaning/u
    );
  }
});
