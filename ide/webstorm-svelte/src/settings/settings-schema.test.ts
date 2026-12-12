import assert from "node:assert/strict";
import { test } from "node:test";

import { Destination } from "winui-svelte-ide/convert/attribute-rewriter.ts";
import { Theme } from "winui-svelte-ide/css/css-media.ts";

import { PreviewSwitch } from "#src/settings/preview-switch.ts";
import { MediaDefault, settingsSchema } from "#src/settings/settings-schema.ts";
import { assumedEnvironment, enabledCssFeatures, isPreviewEnabled } from "#src/settings/settings-values.ts";

const defaults = settingsSchema.parse({});

test("the destination is the style block by default", () => {
  assert.equal(defaults.destination, Destination.STYLE_BLOCK);
});

test("the destination survives being written and read", () => {
  const stored = JSON.parse(JSON.stringify(settingsSchema.parse({ destination: Destination.STYLE_DIRECTIVE })));
  assert.equal(settingsSchema.parse(stored).destination, Destination.STYLE_DIRECTIVE);
});

test("a destination nobody knows is refused, so the store keeps its defaults", () => {
  assert.equal(settingsSchema.safeParse({ destination: "elsewhere" }).success, false);
});

test("the resource hints are on by default and survive being turned off", () => {
  assert.equal(defaults.isResourceHintsEnabled, true);
  assert.equal(settingsSchema.parse({ isResourceHintsEnabled: false }).isResourceHintsEnabled, false);
});

test("every preview is on by default and a turned off one is remembered", () => {
  assert.deepEqual(defaults.disabledPreviews, []);
  const settings = settingsSchema.parse({ disabledPreviews: [PreviewSwitch.MEDIA] });
  assert.equal(
    isPreviewEnabled({
      settings,
      preview: PreviewSwitch.MEDIA
    }),
    false
  );
  assert.equal(
    isPreviewEnabled({
      settings,
      preview: PreviewSwitch.BOX
    }),
    true
  );
  assert.equal(enabledCssFeatures(settings).has(PreviewSwitch.MEDIA), false);
  assert.equal(enabledCssFeatures(settings).has(PreviewSwitch.GRADIENT), true);
});

test("the picture preview is a switch of its own, beside the CSS ones", () => {
  const settings = settingsSchema.parse({ disabledPreviews: [PreviewSwitch.PICTURE] });
  assert.equal(
    isPreviewEnabled({
      settings,
      preview: PreviewSwitch.PICTURE
    }),
    false
  );
  assert.equal(enabledCssFeatures(settings).size, enabledCssFeatures(defaults).size);
});

test("the media query assumes a dark window of 1024 by 768 pixels with motion", () => {
  assert.deepEqual(assumedEnvironment(defaults), {
    theme: Theme.DARK,
    isReducedMotion: false,
    width: MediaDefault.WIDTH,
    height: MediaDefault.HEIGHT
  });
});

test("a window size outside the page's range is refused", () => {
  assert.equal(settingsSchema.safeParse({ mediaWidth: 0 }).success, false);
  assert.equal(settingsSchema.safeParse({ mediaHeight: MediaDefault.MAX_PIXELS + 1 }).success, false);
});

test("remote pictures are previewed by default", () => {
  assert.equal(defaults.isRemotePicturesEnabled, true);
});
