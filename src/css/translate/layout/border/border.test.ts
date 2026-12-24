import { lower, resources } from "#src/css/translate/properties/test-support/fixtures.js";
import { translateStyleSheet } from "#src/css/translate/translate.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function setters(declarations: string) {
  const { setters: found, errors } = lower({
    elementType: null,
    declarations
  });
  assert.deepEqual(errors, [], declarations);
  return Object.fromEntries(found);
}

function errorOf(declarations: string) {
  return lower({
    elementType: null,
    declarations
  }).errors.join();
}

test("the color of a side is the BorderBrush when the sides that are drawn agree", () => {
  assert.deepEqual(setters("border-bottom-width: 2px; border-bottom-color: red"), {
    BorderThickness: "0,0,0,2",
    BorderBrush: "#FF0000"
  });
  assert.deepEqual(setters("border: 1px solid gray; border-top-color: red; border-width: 3px 0 0 0"), {
    BorderThickness: "0,3,0,0",
    BorderBrush: "#FF0000"
  });
  assert.equal(setters("border-block-color: red blue; border-block-width: 0 1px; border-inline-width: 0")["BorderBrush"], "#0000FF");
});

test("two sides of two colors are an error at the later one", () => {
  assert.match(errorOf("border: 1px solid gray; border-top-color: red"), /has no WinUI meaning beside border-(top|right)-color/u);
  assert.match(errorOf("border-color: red blue"), /WinUI has one BorderBrush for the sides that are drawn/u);
  assert.match(errorOf("border: 1px solid gray; border-bottom: 2px solid red"), /border-bottom: 2px solid red has no WinUI meaning beside a side of another color/u);
});

test("the style of a side is whether it has a line", () => {
  assert.equal(setters("border: 1px solid red; border-top-style: none")["BorderThickness"], "1,0,1,1");
  assert.equal(setters("border: 2px solid red; border-style: none solid")["BorderThickness"], "2,0,2,0");
  assert.match(errorOf("border-left-style: dashed"), /border-left-style: expected solid, none or hidden/u);
});

test("a side with no line takes nothing from the others", () => {
  assert.equal(setters("border: 1px solid red; border-top: none")["BorderThickness"], "1,0,1,1");
  assert.equal(setters("border: none; border-bottom: 2px solid red")["BorderThickness"], "0,0,0,2");
});

test("thin, medium and thick are 1, 3 and 5 pixels, on every spelling of a width", () => {
  assert.equal(setters("border-width: thin medium thick 0")["BorderThickness"], "0,1,3,5");
  assert.equal(setters("border-inline-start-width: thick")["BorderThickness"], "5,0,0,0");
  assert.equal(setters("border-block: thin solid red")["BorderThickness"], "0,1,0,1");
});

test("the logical corners are the corners of a left-to-right page", () => {
  assert.equal(
    setters("border-start-start-radius: 1px; border-start-end-radius: 2px; border-end-end-radius: 3px; border-end-start-radius: 4px")["CornerRadius"],
    "1,2,3,4"
  );
});

test("a radius in % is exact on a square, and an error elsewhere", () => {
  assert.equal(setters("width: 40px; height: 40px; border-radius: 50%")["CornerRadius"], "20,20,20,20");
  assert.equal(setters("border-radius: 6px / 6px")["CornerRadius"], "6,6,6,6");
  assert.match(errorOf("width: 40px; height: 20px; border-radius: 50%"), /border-top-left-radius: 50% has no WinUI meaning here/u);
});

test("one side with a color of its own makes the sheet say every border by side, so the cascade settles each", () => {
  const { sheet } = translateStyleSheet({
    file: "t.svelte",
    css: ".a { border: 1px solid gray } .b { border-top-color: red }",
    resources
  });
  const properties = sheet.rules[0]?.declarations.map(({ property }) => property) ?? [];
  assert.ok(properties.includes("border-color"));
  assert.ok(properties.includes("border-left-color"));
  assert.ok(properties.includes("border-left-style"));
});
