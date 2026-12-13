import assert from "node:assert/strict";
import { test } from "node:test";

import { SpotKind } from "winui-svelte-ide/previews/spots/spot-types.ts";
import { spotKindDoc } from "winui-svelte-ide/previews/value-kinds/value-kind-docs.ts";

import { valueDocsHtml } from "#src/hover/value-docs.ts";

function docsOf({ markup, value, kind }: { markup: string; value: string; kind: SpotKind }) {
  return valueDocsHtml({
    text: markup,
    offset: markup.indexOf(value) + 1,
    kindDoc: spotKindDoc(kind)
  });
}

test("a glyph links to the icon font's page and to the prop it is given to", () => {
  const html = docsOf({
    markup: "<FontIcon glyph=\"GripperBarHorizontal\" />",
    value: "GripperBarHorizontal",
    kind: SpotKind.GLYPH
  });
  assert.match(html, /segoe-fluent-icons-font">Segoe Fluent Icons</u);
  assert.match(html, /controls\.fonticon\.glyph\?view=windows-app-sdk-2\.0">FontIcon\.Glyph</u);
});

test("a color links to Color in the UWP reference, and a font family to FontFamily", () => {
  const color = docsOf({
    markup: "<Border background=\"red\" />",
    value: "red",
    kind: SpotKind.COLOR
  });
  const font = docsOf({
    markup: "<TextBlock fontFamily=\"Consolas\" />",
    value: "Consolas",
    kind: SpotKind.FONT
  });
  assert.match(color, /uwp\/api\/windows\.ui\.color">Color</u);
  assert.match(color, /\.background\?view=windows-app-sdk-2\.0">Border\.Background</u);
  assert.match(font, /media\.fontfamily\?view=windows-app-sdk-2\.0">FontFamily</u);
  assert.match(font, /textblock\.fontfamily\?view=windows-app-sdk-2\.0">TextBlock\.FontFamily</u);
});
