import { ElementEnvironment } from "#src/css/runtime/queries/environment.js";
import { installCssRuntime, provideEnvironment, registerPropertyGroups, registerStyleSheet, unregisterStyleSheet } from "#src/css/runtime/runtime.js";
import { control, fake, fakeNative, fakeStore, sheet, styledFakeElement } from "#src/css/runtime/runtime/test-support/fixtures.js";
import { transformGroups } from "#src/css/translate/transform/transform-properties.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// `interpolate-size: allow-keywords` with `transition: height`, on stand-in
// controls whose laid-out height the test sets and whose SizeChanged it raises:
// each change of size, made by the rules or by the content, runs a Storyboard
// from the old height to the new that gives the property back at its end.

const OPEN_HEIGHT = 120;
const GROWN_HEIGHT = 180;
const GLIDE_MILLISECONDS = 260;

provideEnvironment(input => new ElementEnvironment({
  ...input,
  store: fakeStore
}));
installCssRuntime(fakeNative);
registerPropertyGroups(transformGroups());

test("a height glides between 0 and auto, and as its content grows, eased and given back at the end", context => {
  context.mock.timers.enable({ apis: ["Date"] });
  registerStyleSheet(
    sheet({
      id: "glide.svelte",
      css: ".model { height: auto; opacity: 1; interpolate-size: allow-keywords; transition: height 260ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms cubic-bezier(0.16, 1, 0.3, 1) }\n.closed { height: 0; opacity: 0 }"
    })
  );
  const glider = control({
    actualHeight: OPEN_HEIGHT,
    isLoaded: true
  });
  const element = styledFakeElement({
    control: glider,
    elementType: "border"
  });
  const animations: readonly string[] = fake(glider).animations;
  function layOut(height: number) {
    glider.properties["actualHeight"] = height;
    glider.handlers.get("SizeChanged")?.();
  }

  element.setClasses("model");
  assert.equal(animations.length, 0, "nothing glides before a change");

  element.setClasses("model closed");
  layOut(0);
  const heights = animations.filter(xaml => xaml.includes("TargetProperty=\"Height\""));
  assert.equal(heights.length, 1, animations.join("\n"));
  assert.match(heights[0] ?? "", /Value="120".*Value="0"/su, "from the open height to 0");
  assert.match(heights[0] ?? "", /FillBehavior="Stop"/u, "the property is given back at the end");
  assert.match(heights[0] ?? "", /KeySpline="0\.16,1 0\.3,1"/u, "with the curve written");
  assert.ok(animations.some(xaml => xaml.includes("TargetProperty=\"Opacity\"")), "the eased opacity is a Storyboard too");

  context.mock.timers.tick(GLIDE_MILLISECONDS);
  element.setClasses("model");
  layOut(OPEN_HEIGHT);
  assert.match(animations.at(-1) ?? "", /Value="0".*Value="120"/su, "and back open to its content's height");

  context.mock.timers.tick(GLIDE_MILLISECONDS);
  layOut(GROWN_HEIGHT);
  assert.match(animations.at(-1) ?? "", /Value="120".*Value="180"/su, "content that grows glides as well");
  element.dispose();
  unregisterStyleSheet("glide.svelte");
});

test("without interpolate-size a height transition to auto is still refused", () => {
  assert.throws(() => sheet({
    id: "refused.svelte",
    css: ".model { height: auto; transition: height 260ms }"
  }), /lengths written in px/u);
});
