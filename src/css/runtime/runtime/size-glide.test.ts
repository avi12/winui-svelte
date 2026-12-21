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

provideEnvironment(input => new ElementEnvironment({
  ...input,
  store: fakeStore
}));
installCssRuntime(fakeNative);
registerPropertyGroups(transformGroups());

test("a height glides between 0 and auto, and as its content grows, held at the old size until it starts and given back at the end", () => {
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
  const { held, completions } = fake(glider);
  const animations: readonly string[] = fake(glider).animations;
  function completeAll() {
    for (const complete of completions.splice(0)) {
      complete();
    }
  }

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
  assert.equal(held["Height"], OPEN_HEIGHT, "the old height is held in the layout that would show the new one");
  assert.match(heights[0] ?? "", /KeySpline="0\.16,1 0\.3,1"/u, "with the curve written");
  assert.ok(animations.some(xaml => xaml.includes("TargetProperty=\"Opacity\"")), "the eased opacity is a Storyboard too");

  completeAll();
  assert.equal(held["Height"], undefined, "and given back to the rules when the glide completes");
  element.setClasses("model");
  layOut(OPEN_HEIGHT);
  assert.match(animations.at(-1) ?? "", /Value="0".*Value="120"/su, "and back open to its content's height");

  completeAll();
  layOut(GROWN_HEIGHT);
  assert.match(animations.at(-1) ?? "", /Value="120".*Value="180"/su, "content that grows glides as well");
  element.dispose();
  unregisterStyleSheet("glide.svelte");
});

test("an element that starts collapsed glides from nothing when it first shows", () => {
  registerStyleSheet(
    sheet({
      id: "collapsed.svelte",
      css: ".model { height: auto; interpolate-size: allow-keywords; transition: height 260ms ease }"
    })
  );
  const glider = control({ actualHeight: 0 });
  const element = styledFakeElement({
    control: glider,
    elementType: "border"
  });
  const animations: readonly string[] = fake(glider).animations;
  element.setClasses("model");
  glider.handlers.get("Loaded")?.();
  glider.properties["actualHeight"] = OPEN_HEIGHT;
  glider.handlers.get("SizeChanged")?.();
  assert.match(animations.at(-1) ?? "", /Value="0".*Value="120"/su, "from 0 to the height it shows at");
  element.dispose();
  unregisterStyleSheet("collapsed.svelte");
});

test("a height a style attribute sets glides too, under interpolate-size", () => {
  registerStyleSheet(
    sheet({
      id: "bars.svelte",
      css: ".grow { interpolate-size: allow-keywords; transition: height 320ms cubic-bezier(0.16, 1, 0.3, 1) }"
    })
  );
  const bar = control({
    actualHeight: 40,
    isLoaded: true
  });
  const element = styledFakeElement({
    control: bar,
    elementType: "border"
  });
  const animations: readonly string[] = fake(bar).animations;
  element.setClasses("grow");
  element.setInlineStyle("height: 40px");
  element.setInlineStyle("height: 80px");
  bar.properties["actualHeight"] = 80;
  bar.handlers.get("SizeChanged")?.();
  assert.match(animations.at(-1) ?? "", /Value="40".*Value="80"/su, "from the old bar height to the new one");
  element.dispose();
  unregisterStyleSheet("bars.svelte");
});

test("without interpolate-size a height transition to auto is still refused", () => {
  assert.throws(() => sheet({
    id: "refused.svelte",
    css: ".model { height: auto; transition: height 260ms }"
  }), /lengths written in px.*interpolate-size: allow-keywords/u);
});
