import assert from "node:assert/strict";
import { test } from "node:test";

import { SymbolKind } from "intellij-svelte/language";
import { winuiDocs } from "#src/documentation/winui-docs.ts";

const COMPONENT = [
  "<script>",
  "  const mode = 'dark';",
  "</script>",
  "",
  '<Button appearance="accent" onclick={go}>x</Button>',
  "",
  "<style>",
  "  .a {",
  "    -winui-based-on: BodyTextBlockStyle;",
  "    -winui-shadow: composition;",
  "    -winui-based-on: NotAStyle;",
  "    -winui-elevation: 8px;",
  "  }",
  "</style>",
  "",
].join("\n");

function hover(needle: string) {
  return winuiDocs.hover({
    text: COMPONENT,
    path: "Card.svelte",
    offset: COMPONENT.indexOf(needle) + 2,
  })?.html;
}

test("an extension CSS property shows its syntax, description and example", () => {
  const html = hover("-winui-based-on") ?? "";
  assert.match(html, /-winui-based-on: &lt;resource-key&gt;/u);
  assert.match(html, /The WinUI Style this rule is based on/u);
  assert.match(html, /<pre>-winui-based-on: BodyTextBlockStyle;<\/pre>/u);
});

test("a known style key says what it expands to, then documents the property", () => {
  const html = hover("BodyTextBlockStyle") ?? "";
  assert.match(html, /BodyTextBlockStyle \(WinUI style\)/u);
  assert.match(html, /Expands to: <code>the setters of BodyTextBlockStyle/u);
  assert.match(html, /<hr>.*-winui-based-on/su);
});

test("an unknown style key says the build rejects it", () => {
  assert.match(hover("NotAStyle") ?? "", /Not a style .* defines; the build rejects it/u);
});

test("a keyword value of an extension property has its own description", () => {
  assert.match(
    hover("composition") ?? "",
    /-winui-shadow: composition<\/b><p>A Composition DropShadow/u,
  );
});

test("a component, its prop and the value of a prop are documented from the generated web-types", () => {
  const text = '<AppBar closedDisplayMode="Compact" ondragend={go}></AppBar>';
  function docAt(needle: string) {
    const hover = winuiDocs.hover({
      text,
      path: "A.svelte",
      offset: text.indexOf(needle) + 2,
    });
    return hover?.html ?? "";
  }

  assert.match(docAt("AppBar"), /<b>AppBar<\/b>/u);
  assert.match(
    docAt("closedDisplayMode"),
    /closedDisplayMode.*Values:.*Compact.*Icon buttons are displayed/su,
  );
  assert.match(
    docAt("Compact"),
    /closedDisplayMode: Compact<\/b><p>Icon buttons are displayed.*<hr>/su,
  );
  assert.match(docAt("ondragend"), /ondragend|The web event/u);
});

test("a plain web property the plugin does not change shows nothing, so the IDE's own docs stay", () => {
  assert.equal(
    winuiDocs.hover({
      text: "a {\n  margin: 1px;\n}\n",
      path: "a.css",
      offset: 8,
    }),
    null,
  );
});

test("a completion row and the hover show the same html", () => {
  const html = winuiDocs.htmlFor({
    kind: "css-property",
    name: "-winui-elevation",
  });
  assert.equal(html, hover("-winui-elevation"));
});

const LEARN_API = "https://learn.microsoft.com/windows/windows-app-sdk/api/winrt/";
const TYPOGRAPHY = "https://learn.microsoft.com/windows/apps/design/signature-experiences/typography";

function links(html: string) {
  return [...html.matchAll(/<a href="([^"]+)">/gu)].map(match => match[1]);
}

test("an extension property links to the WinUI member it maps to", () => {
  assert.deepEqual(links(hover("-winui-based-on") ?? ""), [`${LEARN_API}microsoft.ui.xaml.style.basedon?view=windows-app-sdk-2.0`]);
  assert.deepEqual(links(hover("-winui-elevation") ?? ""), [`${LEARN_API}microsoft.ui.xaml.media.themeshadow?view=windows-app-sdk-2.0`]);
});

test("a type ramp style key links to typography once, shared with nothing else", () => {
  const html = hover("BodyTextBlockStyle") ?? "";
  assert.deepEqual(links(html).filter(link => link === TYPOGRAPHY), [TYPOGRAPHY]);
  assert.match(html, /WinUI typography<\/a>/u);
});

test("a control style key links to its control, and an unmatched key has no link", () => {
  const text = [".a {", "  -winui-based-on: AccentButtonStyle;", "  -winui-based-on: ExpanderHeaderDownStyle;", "}"].join("\n");
  function docAt(needle: string) {
    return winuiDocs.hover({
       text,
       path: "a.css",
       offset: text.indexOf(needle) + 2 
    })?.html ?? "";
  }

  assert.ok(links(docAt("AccentButtonStyle")).includes(`${LEARN_API}microsoft.ui.xaml.controls.button?view=windows-app-sdk-2.0`));
  assert.ok(!docAt("ExpanderHeaderDownStyle").includes("github.com"));
});

test("no hover links anywhere but Microsoft's documentation, and none twice", () => {
  const html = [hover("-winui-based-on"), hover("BodyTextBlockStyle"), hover("NotAStyle"), hover("composition")].join("");
  for (const link of links(html)) {
    assert.match(link ?? "", /^https:\/\/learn\.microsoft\.com\//u);
  }

  const one = links(hover("BodyTextBlockStyle") ?? "");
  assert.equal(new Set(one).size, one.length);
});

test("a winui-svelte component with no Microsoft page has no link", () => {
  const text = "<Window></Window>";
  const html = winuiDocs.hover({
     text,
     path: "A.svelte",
     offset: 3 
  })?.html ?? "";
  assert.deepEqual(links(html), []);
});

test("an enum member documents itself from the library's table", () => {
  const glyph = winuiDocs.find({
     kind: SymbolKind.SCRIPT_MEMBER,
     name: "Save",
     parent: "FluentGlyph" 
  });
  assert.match(glyph?.description ?? "", /U\+E74E/u);
  assert.match(
    winuiDocs.find({
     kind: SymbolKind.SCRIPT_MEMBER,
     name: "SegoeUI",
     parent: "SystemFont" 
  })?.description ?? "", /Segoe UI/u
  );
  assert.equal(
    winuiDocs.find({
     kind: SymbolKind.SCRIPT_MEMBER,
     name: "Nope",
     parent: "FluentGlyph" 
  }), undefined
  );
});
