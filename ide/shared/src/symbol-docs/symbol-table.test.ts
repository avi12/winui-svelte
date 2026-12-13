import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { SymbolKind } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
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
    assert.match(doc?.description ?? "", /^Write `move` \(or `all-scroll`\)\. WinUI shows it as `InputSystemCursorShape\.SizeAll`\.$/u);
    assert.match(doc?.label ?? "", /^WinUI: /u);
    const plain = {
       kind: SymbolKind.CSS_VALUE,
       name: "red",
       parent: "color" 
    };
    assert.equal(resolved(plain), undefined);
  });
});
