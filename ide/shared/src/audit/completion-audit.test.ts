import assert from "node:assert/strict";
import { test } from "node:test";

import { fluentCodePoints } from "winui-svelte-ide/completions/glyph-table.ts";
import { offeredCursorShapes } from "winui-svelte-ide/completions/css-ide-data.ts";
import { cursorInlineSvg } from "winui-svelte-ide/previews/css-preview-cursor-svg.ts";
import { SymbolKind } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import { winuiSymbolTable } from "winui-svelte-ide/symbol-docs/symbol-table.ts";
import { markupResolver } from "winui-svelte-ide/symbol-docs/markup-docs.ts";
import { winuiStyles } from "winui-svelte-ide/resources/resource-table.ts";
import { styleKeySvg } from "winui-svelte-ide/symbol-docs/style-keys.ts";
import { shadowModeSvg } from "winui-svelte-ide/previews/shadow-mode-svg.ts";

// Every row an editor offers is looked at by a machine: it has a sentence that says what it is, a link where one exists,
// and a picture where one is possible. The counts print per category; any row without fails the test.
const table = winuiSymbolTable();

function docOf({ kind, name, parent }: { kind: string; name: string; parent?: string }) {
  for (const resolve of [...table.resolvers, markupResolver]) {
    const doc = resolve({
       kind,
       name,
       ...parent !== undefined && {
       parent 
    } 
    });
    if (doc !== undefined) {
      return doc;
    }
  }

  return undefined;
}

function report({ category, rows, lacking }: { category: string; rows: number; lacking: string[] }) {
  console.log(`audit ${category}: ${rows} rows, ${lacking.length} without${lacking.length > 0 ? ` (${lacking.slice(0, 8).join(", ")})` : ""}`);
  assert.deepEqual(lacking, [], category);
}

test("every offered value of a -winui property has a sentence and a link", () => {
  const lacking: string[] = [];
  let rows = 0;
  for (const property of table.symbols.filter(each => each.kind === SymbolKind.CSS_PROPERTY)) {
    for (const value of property.values ?? []) {
      rows += 1;
      const doc = docOf({
         kind: SymbolKind.CSS_VALUE,
         name: value.name,
         parent: property.name 
      });
      const isBare = (value.description ?? "") === "";
      const hasNoLink = doc?.url === undefined && property.name !== "-winui-based-on";
      if (isBare || hasNoLink) {
        lacking.push(`${property.name}:${value.name}${isBare ? " (no text)" : " (no link)"}`);
      }
    }
  }
  report({
     category: "css values",
     rows,
     lacking 
  });
});

test("every cursor keyword the editors offer is drawn", () => {
  const shapes = [...offeredCursorShapes()];
  const lacking = shapes.filter(([keyword, shape]) => cursorInlineSvg({
     keyword,
     shape 
  }) === undefined).map(([keyword]) => keyword);
  report({
     category: "cursors",
     rows: shapes.length,
     lacking 
  });
});

test("every shadow mode and every style key is drawn", () => {
  const styles = winuiStyles().map(style => style.name);
  const lacking = [
    ...["theme", "composition"].filter(mode => shadowModeSvg({
       mode,
       size: 16 
    }) === undefined),
    ...styles.filter(name => styleKeySvg({
       name,
       size: 16 
    }) === undefined)
  ];
  report({
     category: "shadow modes and style keys",
     rows: styles.length + 2,
     lacking 
  });
});

test("every glyph the script completion offers has a sentence", () => {
  const glyphs = [...fluentCodePoints().keys()];
  const lacking = glyphs.filter(name => (docOf({
     kind: SymbolKind.SCRIPT_MEMBER,
     name,
     parent: "FluentGlyph" 
  })?.description ?? "") === "").map(name => `FluentGlyph.${name}`);
  report({
     category: "glyphs",
     rows: glyphs.length,
     lacking 
  });
});
