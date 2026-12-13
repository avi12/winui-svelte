import assert from "node:assert/strict";
import { after, test } from "node:test";

import { cssPreviewHover } from "#src/hover/css-preview-hover.ts";
import { resourceHover } from "#src/hover/resource-hover.ts";
import { spotHover } from "#src/hover/spot-hover.ts";
import { settingsSchema } from "#src/settings/settings-schema.ts";
import { createProjects, withCaret, writeProjectFile } from "#src/testing/projects.ts";

const projects = await createProjects();
after(() => projects.remove());
const DEPENDENT = await writeProjectFile({
  project: projects.dependent,
  name: "A.svelte",
  content: ""
});
const UNRELATED = await writeProjectFile({
  project: projects.unrelated,
  name: "A.svelte",
  content: ""
});
const FOREGROUND = "#d4d4d4";
const CARD = "--card-background-fill-color-default";

function cssHover({ marked }: { marked: string }) {
  const { text, offset } = withCaret(marked);
  return cssPreviewHover({
    text,
    offset,
    settings: settingsSchema.parse({}),
    foreground: FOREGROUND
  });
}

function glyphHover({ marked, path = DEPENDENT }: { marked: string; path?: string }) {
  const { text, offset } = withCaret(marked);
  return spotHover({
    text,
    path,
    offset,
    foreground: FOREGROUND
  });
}

function varHover({ marked, isEnabled = true }: { marked: string; isEnabled?: boolean }) {
  const { text, offset } = withCaret(marked);
  return resourceHover({
    text,
    offset,
    isEnabled
  });
}

test("the popup of padding draws the box model", async () => {
  const found = await cssHover({ marked: "<style>\n.a { padding: 8px 1|2px }\n</style>" });
  assert.equal(found?.html.includes("<b>padding</b> 8, 12, 8, 12 px (top, right, bottom, left)"), true);
});

test("the popup of an unsupported property gives its reason", async () => {
  const found = await cssHover({ marked: "<style>\n.a { fl|oat: left }\n</style>" });
  assert.equal(found?.html.includes("has no WinUI meaning"), true);
});

test("the popup of a media condition says whether it holds now", async () => {
  const found = await cssHover({
    marked: "<style>\n@media (prefers-color-sch|eme: dark) { .a { color: red } }\n</style>"
  });
  assert.equal(found?.html.includes("<b>now: yes</b>"), true);
});

test("a value no preview draws gets no popup", async () => {
  assert.equal(await cssHover({ marked: "<style>\n.a { --my-o|wn: 4 }\n</style>" }), null);
});

test("the popup covers the value, so the pointer anywhere on it shows it", async () => {
  const marked = "<style>\n.a { padding: 8px 1|2px }\n</style>";
  const found = await cssHover({ marked });
  const { text } = withCaret(marked);
  assert.equal(text.slice(found?.start, found?.end).includes("8px 12px"), true);
});

test("an icon name previews its icon and code point", async () => {
  const found = await glyphHover({ marked: '<FontIcon glyph="Sa|ve" />' });
  assert.equal(found?.html.includes("<b>Save</b> U+E74E"), true);
  assert.equal(found?.html.includes('<img src="data:image/svg+xml;base64,'), true);
});

test("a string in an expression previews its own icon", async () => {
  const found = await glyphHover({ marked: "<FontIcon glyph={isReady ? \"Save\" : 'Pl|ay'} />" });
  assert.equal(found?.html.includes("<b>Play</b>"), true);
});

test("another component, an unknown name and a project without the dependency get no preview", async () => {
  assert.equal(await glyphHover({ marked: '<TextBlock glyph="Sa|ve" />' }), null);
  assert.equal(await glyphHover({ marked: '<FontIcon glyph="No|pe" />' }), null);
  assert.equal(
    await glyphHover({
      marked: '<FontIcon glyph="Sa|ve" />',
      path: UNRELATED
    }),
    null
  );
});

test("a color previews as a swatch with its value", async () => {
  const found = await glyphHover({ marked: '<Border background="#0|af" />' });
  assert.equal(found?.html.includes("<code>#00aaff</code>"), true);
});

test("a font family previews as a line drawn in it", async () => {
  const found = await glyphHover({ marked: '<Border style="font-family: Consol|as" />' });
  assert.equal(found?.html.includes("<b>Consolas</b>"), true);
});

test("a resource name shows its light and dark value", async () => {
  const found = await varHover({
    marked: `<style>.a { background: var(${CARD.slice(0, 8)}|${CARD.slice(8)}) }</style>`
  });
  assert.equal(found?.html.includes("light <code>#ffffffb3</code>"), true);
  assert.equal(found?.html.includes("dark <code>#ffffff0d</code>"), true);
  assert.equal(found?.html.includes("<b>CardBackgroundFillColorDefault</b> Color"), true);
});

test("an apps own property gets none", async () => {
  assert.equal(await varHover({ marked: "<style>.a { color: var(--my-|own) }</style>" }), null);
});

test("nothing is shown for a resource with the hints off", async () => {
  const marked = `<style>.a { background: var(${CARD.slice(0, 8)}|${CARD.slice(8)}) }</style>`;
  assert.equal(
    await varHover({
      marked,
      isEnabled: false
    }),
    null
  );
});

test("a cursor keyword in a style block, a style attribute and a style directive shows its drawn shape", async () => {
  for (const marked of [
    "<style>\n.a { cursor: ew-res|ize !important }\n</style>",
    "<div style=\"cursor: Ew-Res|ize\"></div>",
    "<div style:cursor=\"ew-res|ize\"></div>"
  ]) {
    const found = await cssHover({ marked });
    assert.equal(found?.html.includes("SizeWestEast"), true, marked);
    const encoded = /base64,([^"]+)"/u.exec(found?.html ?? "")?.[1] ?? "";
    assert.equal(Buffer.from(encoded, "base64").toString().includes(FOREGROUND), true, marked);
  }
});

test("a lookalike of a cursor keyword shows no shape", async () => {
  const found = await cssHover({ marked: "<style>\n.a { color: poin|ter }\n</style>" });
  assert.equal(found?.html.includes("SizeWestEast") ?? false, false);
});

test("the popup of a cursor keyword ends with the MDN link the IDE's own docs would have shown", async () => {
  const found = await cssHover({ marked: "<style>\n.a { cursor: mo|ve }\n</style>" });
  assert.equal(found?.html.includes('<a href="https://developer.mozilla.org/docs/Web/CSS/cursor">MDN: cursor</a> · <a href="https://learn.microsoft.com/windows/windows-app-sdk/api/winrt/microsoft.ui.input.inputsystemcursorshape">WinUI: InputSystemCursorShape.SizeAll</a>'), true);
});

test("a drag cursor, which InputSystemCursorShape does not list, links MDN's cursor page", async () => {
  const found = await cssHover({ marked: "<style>\n.a { cursor: co|py }\n</style>" });
  assert.equal(found?.html.includes("inputsystemcursorshape"), false);
  assert.equal(found?.html.includes("developer.mozilla.org/docs/Web/CSS/cursor"), true);
});

test("a keyword WinUI names gets one popup, with the two names as rendered text", async () => {
  const found = await cssHover({ marked: "<style>\n.a { text-align: cen|ter }\n</style>" });
  assert.equal(found?.html.includes("<p>Write <code>center</code>.</p>") && found?.html.includes("<p>WinUI shows it as <code>TextAlignment.Center</code>.</p>"), true);
  assert.equal(found?.html.includes("`"), false);
});

test("no hover repeats a paragraph, whichever sources say it", async () => {
  for (const marked of ["<style>\n.a { cursor: mo|ve }\n</style>", "<style>\n.a { text-align: cen|ter }\n</style>"]) {
    const found = await cssHover({ marked });
    const paragraphs = [...(found?.html ?? "").matchAll(/<p>(.*?)<\/p>/gu)].map(match => match[1]);
    assert.equal(paragraphs.length > 0, true);
    assert.deepEqual(paragraphs.filter((paragraph, index) => paragraphs.indexOf(paragraph) !== index), []);
  }
});
