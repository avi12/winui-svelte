import { installCssRuntime, registerPropertyGroups, registerStyleSheet, unregisterStyleSheet } from "#src/css/runtime/runtime.js";
import { transformGroups } from "#src/css/translate/transform/transform-properties.js";
import { control, fake, fakeNative, sheet, styledFakeElement } from "#src/css/runtime/runtime/test-support/fixtures.js";
import { builtStyles } from "#src/css/runtime/engine/style-cache.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const FRAMES = 300;
const BASE_HEIGHT = 20;
const SWING = 15;

installCssRuntime(fakeNative);

test("a style: height that changes every frame never builds the class Style again", () => {
  registerStyleSheet(
    sheet({
      id: "wave.svelte",
      css: ".bar { width: 3px; background-color: red; opacity: 0.5 }"
    })
  );
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("bar");
  const classStyle = target.style;
  const builtBefore = builtStyles.size;
  for (let i = 0; i < FRAMES; i++) {
    element.setInlineStyle(`height: ${BASE_HEIGHT + SWING * Math.sin(i / 7)}px`);
  }

  assert.equal(target.style, classStyle);
  assert.equal(target.styleChanges, 1, "the class Style was set once");
  assert.equal(builtStyles.size, builtBefore, "no Style was built for an inline value");
  assert.equal(target.localWrites, FRAMES);
  assert.equal(fake(target).locals["Height"], String(BASE_HEIGHT + SWING * Math.sin((FRAMES - 1) / 7)));
  element.dispose();
  unregisterStyleSheet("wave.svelte");
});

test("each simple property of a style attribute is a local value", () => {
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setInlineStyle("width: 3px; height: 4px; min-width: 1px; max-height: 9px; opacity: 0.4; margin: 1px 2px; padding: 4px; background-color: red; border-radius: 2px");
  assert.deepEqual(target.locals, {
    Width: "3",
    Height: "4",
    MinWidth: "1",
    MaxHeight: "9",
    Opacity: "0.4",
    Margin: "2,1,2,1",
    Padding: "4,4,4,4",
    Background: "#FF0000",
    CornerRadius: "2,2,2,2"
  });
  assert.equal(target.style, null, "nothing was left for a Style");
  element.dispose();
});

test("a local value is left in the Style where the cascade needs it there", () => {
  registerPropertyGroups(transformGroups());
  registerStyleSheet(
    sheet({
      id: "outranked.svelte",
      css: ".tall { height: 10px !important }\n.top { margin-top: 5px }\n.glide { opacity: 1; transition: opacity 200ms }"
    })
  );
  const cases = [
    ["tall", "height: 4px", /Property="Height" Value="10"/u],
    ["top", "margin-left: 2px", /Property="Margin" Value="2,5,0,0"/u],
    ["glide", "opacity: 0.5", /Property="Opacity" Value="0.5"/u]
  ] as const;
  for (const [classes, css, expected] of cases) {
    const target = control();
    const element = styledFakeElement({
      control: target,
      elementType: "border"
    });
    element.setClasses(classes);
    element.setInlineStyle(css);
    assert.deepEqual(target.locals, {}, classes);
    assert.match(target.style ?? "", expected, classes);
    element.dispose();
  }

  unregisterStyleSheet("outranked.svelte");
});

test("a declaration that is not a plain literal stays in the Style, beside the local values", () => {
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "text-block"
  });
  element.setInlineStyle("height: 4px; font-size: 20px");
  assert.deepEqual(target.locals, { Height: "4" });
  assert.match(target.style ?? "", /Property="FontSize" Value="20"/u);
  assert.doesNotMatch(target.style ?? "", /Height/u);
  element.dispose();
});
