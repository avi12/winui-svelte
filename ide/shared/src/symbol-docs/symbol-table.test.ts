import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { SymbolKind } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import { shadowModeResolver } from "winui-svelte-ide/symbol-docs/css-docs.ts";
import { winuiValueEntries } from "winui-svelte-ide/symbol-docs/winui-values.ts";
import { winuiSymbolTable } from "winui-svelte-ide/symbol-docs/symbol-table.ts";

const { symbols, resolvers } = winuiSymbolTable();

function resolved(context: Parameters<(typeof resolvers)[number]>[0]) {
  return resolvers.map(resolve => resolve(context)).find(Boolean);
}

describe("the winui-svelte symbol table", () => {
  it("lists the -winui-* properties and no standard one", () => {
    const names = symbols.filter(({ kind }) => kind === SymbolKind.CSS_PROPERTY).map(({ name }) => name);
    assert.ok(names.includes("-winui-based-on"));
    assert.ok(names.every(name => name.startsWith("-winui-")));
  });

  it("finds a prop inherited from a base class, with its values", () => {
    const doc = resolved({
      kind: SymbolKind.MARKUP_ATTRIBUTE,
      name: "clickMode",
      owner: "Button"
    });
    assert.ok(doc?.values?.some(({ name }) => name === "Press"));
    assert.match(doc?.url ?? "", /buttonbase\.clickmode$/u);
    assert.equal(
      resolved({
        kind: SymbolKind.MARKUP_ATTRIBUTE,
        name: "isEnabled",
        owner: "Button"
      }),
      undefined
    );
  });

  it("documents a style key, a glyph and a font member", () => {
    assert.ok(
      resolved({
        kind: SymbolKind.CSS_VALUE,
        name: "BodyTextBlockStyle",
        parent: "-winui-based-on"
      })
    );
    assert.match(
      resolved({
        kind: SymbolKind.SCRIPT_MEMBER,
        name: "Save",
        parent: "FluentGlyph"
      })?.description ?? "",
      /U\+E74E/u
    );
    assert.ok(
      resolved({
        kind: SymbolKind.SCRIPT_MEMBER,
        name: "Press",
        parent: "ClickMode"
      })
    );
  });

  it("knows nothing of what it does not document", () => {
    assert.equal(
      resolved({
        kind: SymbolKind.MARKUP_ATTRIBUTE,
        name: "class",
        owner: "div"
      }),
      undefined
    );
  });

  it("names a web keyword that has a WinUI name, and none that has not", () => {
    const doc = resolved({
       kind: SymbolKind.CSS_VALUE,
       name: "move",
       parent: "cursor" 
    });
    assert.match(doc?.description ?? "", /Write `move` \(or `all-scroll`\)\.\n\nWinUI shows it as `InputSystemCursorShape\.SizeAll`.$/u);
    assert.match(doc?.label ?? "", /^WinUI: /u);
    const plain = {
       kind: SymbolKind.CSS_VALUE,
       name: "red",
       parent: "color" 
    };
    assert.equal(resolved(plain), undefined);
  });

  it("gives every CSS value that has a WinUI meaning docs with a link and what it becomes in WinUI", () => {
    const lacking = winuiValueEntries().filter(([property, keyword]) => {
      const doc = resolved({
        kind: SymbolKind.CSS_VALUE,
        name: keyword,
        parent: property
      });
      const isComplete = doc !== undefined && (doc.url ?? "").startsWith("https://") && doc.description.includes("WinUI");
      return !isComplete;
    }).map(([property, keyword]) => `${property}: ${keyword}`);
    assert.deepEqual(lacking, []);
  });

  it("draws every cursor keyword in its popup, those the package draws itself included", () => {
    for (const name of ["move", "-webkit-grab", "zoom-in"]) {
      const doc = resolved({
        kind: SymbolKind.CSS_VALUE,
        name,
        parent: "cursor"
      });
      assert.match(doc?.description ?? "", /!\[[^\]]*\]\(data:image\/svg\+xml;base64,/u, name);
    }
  });
});

describe("-winui-shadow modes", () => {
  it("each draws its picture, says what it does and links its WinUI page", () => {
    for (const mode of ["theme", "composition"]) {
      const doc = shadowModeResolver({
        kind: SymbolKind.CSS_VALUE,
        name: mode,
        parent: "-winui-shadow"
      });
      assert.match(doc?.description ?? "", /data:image\/svg\+xml/u);
      assert.match(doc?.url ?? "", /learn\.microsoft\.com/u);
      assert.ok(doc?.picture?.startsWith("<svg"));
    }
  });
});
