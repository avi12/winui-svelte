import assert from "node:assert/strict";
import { test } from "node:test";

import { SpotKind } from "winui-svelte-ide/previews/spots/spot-types.ts";
import { spotKindDoc } from "winui-svelte-ide/previews/value-kinds/value-kind-docs.ts";

import { valueDocsHtml } from "#src/hover/value-docs.ts";

test("a value's section links its kind's page once, and never the prop's, which the prop section links", () => {
  const glyph = valueDocsHtml(spotKindDoc(SpotKind.GLYPH));
  const color = valueDocsHtml(spotKindDoc(SpotKind.COLOR));
  const font = valueDocsHtml(spotKindDoc(SpotKind.FONT));
  assert.match(glyph, /segoe-fluent-icons-font">Segoe Fluent Icons</u);
  assert.match(color, /uwp\/api\/windows\.ui\.color">Color</u);
  assert.match(font, /media\.fontfamily">FontFamily</u);
  for (const html of [glyph, color, font]) {
    assert.equal(html.match(/<a /gu)?.length, 1);
  }
});
