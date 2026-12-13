import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { winuiValueEntries, winuiValueOf } from "winui-svelte-ide/symbol-docs/winui-values.ts";

describe("winuiValueOf", () => {
  it("names the WinUI member of a web keyword, across properties", () => {
    assert.equal(
      winuiValueOf({
       property: "cursor",
       value: "move" 
    })?.member, "SizeAll"
    );
    assert.equal(
      winuiValueOf({
       property: "text-align",
       value: "center" 
    })?.label, "WinUI: TextAlignment.Center"
    );
    assert.equal(
      winuiValueOf({
       property: "display",
       value: "none" 
    })?.member, "Collapsed"
    );
    assert.equal(
      winuiValueOf({
       property: "font-style",
       value: "italic" 
    })?.member, "Italic"
    );
  });

  it("names the scroll bar visibility of an overflow keyword", () => {
    assert.equal(
      winuiValueOf({
       property: "overflow-x",
       value: "scroll" 
    })?.label, "WinUI: ScrollBarVisibility.Visible"
    );
  });

  it("has nothing for a keyword WinUI does not name", () => {
    assert.equal(
      winuiValueOf({
       property: "cursor",
       value: "copy" 
    }), undefined
    );
    assert.equal(
      winuiValueOf({
       property: "display",
       value: "nonsense" 
    }), undefined
    );
  });

  it("covers every discrete property that sets a WinUI enum", () => {
    const properties = new Set(winuiValueEntries().map(([property]) => property));
    for (const property of ["cursor", "text-align", "text-wrap", "text-overflow", "font-style", "flex-direction", "visibility", "display", "object-fit", "color-scheme"]) {
      assert.equal(properties.has(property), true, property);
    }
  });
});

it("a keyword's hover says what to write, its synonyms, and the WinUI member it becomes, which is not writable", async () => {
  const { winuiValueSentence } = await import("winui-svelte-ide/symbol-docs/winui-values.ts");
  assert.equal(
    winuiValueSentence({
    property: "cursor",
    value: "move"
  }), "Write `move` (or `all-scroll`).\n\nWinUI shows it as `InputSystemCursorShape.SizeAll`."
  );
  assert.equal(
    winuiValueSentence({
    property: "text-align",
    value: "center"
  }), "Write `center`.\n\nWinUI shows it as `TextAlignment.Center`."
  );
});
