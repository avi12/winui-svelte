import { rulesOf } from "#src/css/translate/functions/test-support/described.js";
import { errors, stylesFor } from "#src/css/translate/translate/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function settersOf({ css, classes = ["x"], inline = "" }: {
  css: string;
  classes?: string[];
  inline?: string;
}) {
  return stylesFor({
    css,
    facts: {
      elementType: "border",
      classes
    },
    inline
  });
}

test("unset, initial and revert give a property back to WinUI", () => {
  for (const keyword of ["unset", "initial", "revert", "UNSET"]) {
    assert.deepEqual(
      settersOf({
      css: `.x { width: 5px; height: 3px } .big { width: ${keyword} }`,
      classes: ["x", "big"]
    }), [["Height", "3"]], keyword
    );
  }
});

test("a shorthand gives back every longhand it has", () => {
  assert.deepEqual(
    settersOf({
    css: ".x { border: 1px solid red; padding: 4px; background: red } .big { border: unset; padding: initial; background: revert }",
    classes: ["x", "big"]
  }), []
  );
});

test("a longhand after the keyword is set again", () => {
  assert.deepEqual(settersOf({ css: ".x { margin: 4px; margin: unset; margin-left: 2px }" }), [["Margin", "2,0,0,0"]]);
});

test("revert-layer is the value of the layers below", () => {
  const css = "@layer base, theme; @layer base { .x { width: 5px } } @layer theme { .x { width: 9px } .big { width: revert-layer; height: revert-layer } }";
  assert.deepEqual(
    settersOf({
    css,
    classes: ["x", "big"]
  }), [["Width", "5"]]
  );
  assert.deepEqual(settersOf({ css: "@layer base { .x { width: 5px } } .x { width: 7px } .x { width: revert-layer }" }), [["Width", "5"]]);
});

test("revert-layer in a style attribute is what the rules say", () => {
  assert.deepEqual(
    settersOf({
    css: ".x { width: 5px }",
    inline: "width: revert-layer"
  }), [["Width", "5"]]
  );
});

test("revert-rule is the value without the rule it is in", () => {
  assert.deepEqual(
    settersOf({
    css: ".x { width: 5px } .big { width: 9px; width: revert-rule }",
    classes: ["x", "big"]
  }), [["Width", "5"]]
  );
});

test("an important keyword wins over a normal value", () => {
  assert.deepEqual(
    settersOf({
    css: ".x { width: unset !important } .big { width: 9px }",
    classes: ["x", "big"]
  }), []
  );
});

test("all gives everything back, and what comes after it is set", () => {
  assert.deepEqual(
    settersOf({
    css: ".x { width: 5px; opacity: 0.5 } .big { all: unset; height: 3px }",
    classes: ["x", "big"]
  }), [["Height", "3"]]
  );
  assert.deepEqual(
    settersOf({
    css: "@layer base { .x { width: 5px } } .x { width: 9px; opacity: 0.5 } .big { all: revert-layer }",
    classes: ["x", "big"]
  }), [["Width", "5"]]
  );
});

test("inherit is unset for what WinUI inherits, and an error for the rest", () => {
  assert.deepEqual(rulesOf("text-block { color: inherit; font-size: inherit }"), ["text-block { color: unset; font-size: unset }"]);
  assert.match(errors(".x { width: inherit }").join(), /width: inherit has no WinUI meaning \(WinUI inherits only the text color, the font and the direction/u);
});

test("a keyword does not make a property WinUI has not", () => {
  assert.match(errors(".x { nonsense: unset }").join(), /nonsense has no WinUI meaning/u);
  assert.match(errors(".x { width: 1px unset }").join(), /width: expected a single value/u);
});

test("inherit on a control is an error: WinUI's own style of it sets the color", () => {
  assert.match(errors("button { color: inherit }").join(), /color: inherit has no WinUI meaning \(WinUI's own style of a <button> sets it/u);
  assert.deepEqual(rulesOf("content-control { font-size: inherit }"), ["content-control { font-size: unset }"]);
});

test("a keyword in a keyframe is an error", () => {
  assert.match(errors("@keyframes k { to { opacity: unset } } .x { width: 1px }").join(), /opacity: unset in @keyframes has no WinUI meaning/u);
});
