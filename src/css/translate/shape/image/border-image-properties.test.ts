import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function brushOf(declarations: string) {
  const result = lower({
    elementType: "border",
    declarations
  });
  assert.deepEqual(result.errors, [], declarations);
  return new Map(result.setters).get("BorderBrush");
}

function errorOf(declarations: string) {
  return lower({
    elementType: "border",
    declarations
  }).errors.join("\n");
}

const BRUSH = "<LinearGradientBrush StartPoint=\"0,0.5\" EndPoint=\"1,0.5\"><GradientStop Color=\"#FF0000\" Offset=\"0\"/><GradientStop Color=\"#0000FF\" Offset=\"1\"/></LinearGradientBrush>";

test("a gradient is the BorderBrush, over a border-color", () => {
  assert.equal(brushOf("border: 2px solid red; border-image: linear-gradient(to right, red, blue) 1"), BRUSH);
  assert.equal(brushOf("border-image-source: linear-gradient(to right, red, blue)"), BRUSH);
});

test("the parts a brush always draws are taken in the shorthand, in any order", () => {
  assert.equal(brushOf("border-image: round linear-gradient(to right, red, blue) 30% 10 / 1 / 0 stretch"), BRUSH);
  assert.equal(brushOf("border: 1px solid red; border-image: none"), "#FF0000");
});

test("what a border's brush cannot draw says what to write", () => {
  assert.match(errorOf("border-image: url(frame.png) 30 round"), /<image> with nineGrid/u);
  assert.match(errorOf("border-image: linear-gradient(red, blue) 1 fill"), /background-image/u);
  assert.match(errorOf("border-image: linear-gradient(red, blue) 1 / 10px"), /set border-width/u);
  assert.match(errorOf("border-image-outset: 4px"), /inside the element/u);
  assert.match(errorOf("border-image: linear-gradient(red, blue 10px, red) 1"), /stops in percent/u);
  assert.match(errorOf("border-image-repeat: sometimes"), /one or two of stretch/u);
  assert.match(errorOf("border-image-slice: wide"), /one to four numbers/u);
});
