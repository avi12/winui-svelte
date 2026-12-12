import assert from "node:assert/strict";
import { test } from "node:test";

import type { Inlay } from "intellij-svelte/entrypoints";

import { cssPreviewInlays } from "#src/inlays/css-preview-inlays.ts";
import { PreviewSwitch } from "#src/settings/preview-switch.ts";
import { settingsSchema } from "#src/settings/settings-schema.ts";

const FOREGROUND = "#d4d4d4";

async function inlaysOf({
  text,
  path,
  settings = settingsSchema.parse({})
}: {
  text: string;
  path?: string;
  settings?: ReturnType<typeof settingsSchema.parse>;
}) {
  const inlays: Inlay[] = await cssPreviewInlays({
    text,
    ...(path !== undefined && {
      path
    }),
    settings,
    foreground: FOREGROUND
  });
  return inlays;
}

async function offsetsOf(options: Parameters<typeof inlaysOf>[0]) {
  return (await inlaysOf(options)).map(inlay => inlay.offset).toSorted((first, second) => first - second);
}

test("a gradient gets a bar before it and a contrast ratio after the text color", async () => {
  const text =
    "<style>\n.a { color: #767676; background: #fff; background-image: linear-gradient(red, blue) }\n</style>";
  assert.deepEqual(
    await offsetsOf({ text }),
    [text.indexOf("#767676") + "#767676".length, text.indexOf("linear-gradient")].toSorted(
      (first, second) => first - second
    )
  );
});

test("an easing gets a curve and a media condition its answer", async () => {
  const text = "<style>\n@media (min-width: 600px) { .a { transition: opacity 1s ease-in } }\n</style>";
  assert.deepEqual(
    await offsetsOf({ text }),
    [text.indexOf("(min-width") + "(min-width: 600px)".length, text.indexOf("opacity")].toSorted(
      (first, second) => first - second
    )
  );
});

test("the contrast ratio is text drawn into the line with its width", async () => {
  const text = "<style>\n.a { color: #767676; background: #fff }\n</style>";
  const [inlay] = await inlaysOf({ text });
  assert.equal(inlay?.image !== undefined && "svg" in inlay.image && inlay.image.svg.includes("4.5:1 AA"), true);
  assert.equal(inlay?.tooltip, "4.5:1 AA");
  assert.equal(inlay?.height, 16);
});

test("the gradient bar keeps the size its picture states", async () => {
  const [inlay] = await inlaysOf({ text: "<style>\n.a { background-image: linear-gradient(red, blue) }\n</style>" });
  assert.equal(inlay !== undefined && inlay.width !== undefined && inlay.width > 16, true);
});

test("a preview turned off draws nothing", async () => {
  const settings = settingsSchema.parse({ disabledPreviews: [PreviewSwitch.GRADIENT] });
  assert.deepEqual(
    await offsetsOf({
      text: "<style>\n.a { background-image: linear-gradient(red, blue) }\n</style>",
      settings
    }),
    []
  );
});

test("the media answer follows the environment the settings assume", async () => {
  const text = "<style>\n@media (prefers-color-scheme: light) { .a { color: red } }\n</style>";
  const dark = await inlaysOf({ text });
  const light = await inlaysOf({
    text,
    settings: settingsSchema.parse({ mediaTheme: "light" })
  });
  assert.equal(dark[0]?.tooltip, "now: no");
  assert.equal(light[0]?.tooltip, "now: yes");
});

test("a cursor keyword gets its shape drawn in the editor text color before it, until it is turned off", async () => {
  const text = "<style>\n.a { cursor: ew-resize !important }\n</style>";
  const [inlay] = await inlaysOf({ text });
  assert.equal(inlay?.offset, text.indexOf("ew-resize"));
  assert.equal(inlay?.image !== undefined && "svg" in inlay.image && inlay.image.svg.includes(FOREGROUND), true);
  assert.deepEqual(
    await offsetsOf({
      text,
      settings: settingsSchema.parse({ disabledPreviews: [PreviewSwitch.CURSOR] })
    }),
    []
  );
});

test("a CSS file gets the same bars, at the offsets of the file", async () => {
  const text = ".a { background-image: linear-gradient(red, blue) }" + String.fromCharCode(10);
  assert.deepEqual(
    await offsetsOf({
      text,
      path: "app.css"
    }),
    [text.indexOf("linear-gradient")]
  );
});
