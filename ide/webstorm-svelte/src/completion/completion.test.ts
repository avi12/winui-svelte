import assert from "node:assert/strict";
import { after, test } from "node:test";

import type { CompletionItem } from "intellij-svelte/entrypoints";

import { cursorCompletion } from "#src/completion/cursor-completion.ts";
import { resourceCompletion } from "#src/completion/resource-completion.ts";
import { spotCompletion } from "#src/completion/spot-completion.ts";
import { valueCompletion } from "#src/completion/value-completion.ts";
import { componentClassCompletion } from "#src/references/component-class-references.ts";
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
const FAMILIES = ["Consolas", "Segoe UI"];

async function spots({ marked, path = DEPENDENT }: { marked: string; path?: string }) {
  const { text, offset } = withCaret(marked);
  const items: CompletionItem[] = await spotCompletion({
    text,
    path,
    offset,
    foreground: "#d4d4d4",
    listFamilies: async () => FAMILIES
  });
  return items;
}

function resources({ marked, isEnabled = true }: { marked: string; isEnabled?: boolean }) {
  const { text, offset } = withCaret(marked);
  return resourceCompletion({
    text,
    offset,
    isEnabled
  });
}

test("a string in an expression is completed with the icon names only", async () => {
  const items = await spots({ marked: "<FontIcon glyph={isReady ? \"|\" : 'Play'} />" });
  assert.equal(
    items.some(item => item.label === "Save"),
    true
  );
  assert.equal(
    items.some(item => item.label === "red"),
    false
  );
});

test("the names carry the icon and the code point", async () => {
  const items = await spots({ marked: '<FontIcon glyph="|" />' });
  const save = items.find(item => item.label === "Save");
  assert.equal(save?.detail, "U+E74E");
  assert.equal(save?.image !== undefined && "glyph" in save.image && save.image.glyph.fontFamily === "Segoe Fluent Icons", true);
});

test("the names are not duplicated", async () => {
  const labels = (await spots({ marked: '<FontIcon glyph="|" />' })).map(item => item.label);
  assert.equal(new Set(labels).size, labels.length);
});

test("the completion replaces the value the caret is in", async () => {
  const marked = '<FontIcon glyph="Sa|" />';
  const { text } = withCaret(marked);
  const [first] = await spots({ marked });
  assert.equal(text.slice(first?.replaceStart, first?.replaceEnd), "Sa");
});

test("another component gets no Fluent names", async () => {
  assert.deepEqual(await spots({ marked: '<TextBlock glyph="|" />' }), []);
});

test("nothing is added without the dependency", async () => {
  assert.deepEqual(
    await spots({
      marked: '<FontIcon glyph="|" />',
      path: UNRELATED
    }),
    []
  );
});

test("a color prop is completed with the color names, each with a swatch", async () => {
  const items = await spots({ marked: '<Border background="|" />' });
  const red = items.find(item => item.label === "red");
  assert.equal(red?.detail, "#ff0000");
  assert.equal(red?.image !== undefined && "svg" in red.image && red.image.svg.includes('fill="#ff0000"'), true);
});

test("an installed family is offered as a sample of itself, quoted when it has a space", async () => {
  const items = await spots({ marked: '<Border style="font-family: |" />' });
  assert.deepEqual(
    items.map(item => [item.label, item.insertText, item.fontFamily]),
    [
      ["Consolas", "Consolas", "Consolas"],
      ["Segoe UI", "'Segoe UI'", "Segoe UI"]
    ]
  );
});

test("the font family of a style attribute, a directive and a style block is recognised", async () => {
  assert.equal((await spots({ marked: '<Border style:font-family="|" />' })).length, FAMILIES.length);
  assert.equal((await spots({ marked: "<style>\n.a { font-family: | }\n</style>" })).length, FAMILIES.length);
});

test("another prop is not a font family", async () => {
  assert.equal(
    (await spots({ marked: '<Border style="width: |" />' })).some(item => item.fontFamily !== undefined),
    false
  );
});

test("a var call is completed with the resources, and a color has a swatch", async () => {
  const items = await resources({ marked: "<style>.a { color: var(--|) }</style>" });
  const card = items.find(item => item.label === "--card-background-fill-color-default");
  assert.equal(card?.detail, "Color");
  assert.equal(card !== undefined && "image" in card && card.image.svg.includes("<rect"), true);
  assert.equal(card?.documentation.includes("<b>CardBackgroundFillColorDefault</b> Color"), true);
});

test("a corner radius row draws its rounded corner, a string row nothing", async () => {
  const items = await resources({ marked: "<style>.a { color: var(--|) }</style>" });
  const radius = items.find(item => item.label === "--control-corner-radius");
  assert.equal(radius !== undefined && "image" in radius, true);
  const strings = items.filter(item => item.detail === "String");
  assert.equal(strings.some(item => "image" in item), false);
});

test("nothing is offered outside a var call or with the setting off", async () => {
  assert.deepEqual(await resources({ marked: "<style>.a { color: red| }</style>" }), []);
  assert.deepEqual(
    await resources({
      marked: "<style>.a { color: var(--|) }</style>",
      isEnabled: false
    }),
    []
  );
});

test("a class string of a component offers the rules of the style block", async () => {
  const marked = '<TextBlock class={["|"]} />\n<style>\n  .note { color: red; }\n  .memo { color: blue; }\n</style>';
  const { text, offset } = withCaret(marked);
  const items = await componentClassCompletion({
    text,
    offset
  });
  assert.deepEqual(
    items.map(item => item.label),
    ["note", "memo"]
  );
});

test("a class string completion replaces the word being typed", async () => {
  const marked = '<TextBlock class={["no|"]} />\n<style>\n  .note { color: red; }\n</style>';
  const { text, offset } = withCaret(marked);
  const [item] = await componentClassCompletion({
    text,
    offset
  });
  assert.equal(text.slice(item?.replaceStart, item?.replaceEnd), "no");
});

test("an html element class offers nothing", async () => {
  const marked = '<div class={["|"]}></div>\n<style>\n  .note { color: red; }\n</style>';
  const { text, offset } = withCaret(marked);
  assert.deepEqual(
    await componentClassCompletion({
      text,
      offset
    }),
    []
  );
});

test("the members of FluentGlyph and SystemFont are completed with their previews, once each", async () => {
  const glyphs = await spots({ marked: "<FontIcon glyph={FluentGlyph.Sa|} />" });
  const save = glyphs.find(item => item.label === "Save");
  assert.equal(save?.image !== undefined && "glyph" in save.image, true);
  assert.equal(save?.documentation?.includes("<img"), true);
  assert.equal(save?.replaceStart, "<FontIcon glyph={FluentGlyph.".length);
  assert.equal(new Set(glyphs.map(item => item.label)).size, glyphs.length);
  const fonts = await spots({ marked: "<TextBlock fontFamily={SystemFont.|} />" });
  const segoe = fonts.find(item => item.label === "SegoeUI");
  assert.equal(segoe?.detail, "Segoe UI");
  assert.equal(segoe?.fontFamily, "Segoe UI");
  assert.equal(segoe?.documentation !== undefined, true);
  assert.equal(
    fonts.some(item => item.label === "Segoe UI"),
    false
  );
});

test("members are not completed in a project that does not use the library", async () => {
  const items = await spots({
    marked: "<FontIcon glyph={FluentGlyph.|} />",
    path: UNRELATED
  });
  assert.deepEqual(items, []);
});

test("a name that stands for a value is not replaced by one", async () => {
  const items = await spots({ marked: '<script>const icon = "Save";</script><FontIcon glyph={ic|on} />' });
  assert.deepEqual(items, []);
});

async function cursors({ marked, name = "A.svelte" }: { marked: string; name?: string }) {
  const { text, offset } = withCaret(marked);
  const path = await writeProjectFile({
    project: projects.dependent,
    name,
    content: ""
  });
  const items: CompletionItem[] = await cursorCompletion({
    text,
    path,
    offset,
    foreground: "#d4d4d4"
  });
  return items;
}

test("a cursor keyword in a style block enriches the IDE's row with the cursor drawing", async () => {
  const items = await cursors({ marked: "<style>\n  a { cursor: po| }\n</style>" });
  const pointer = items.find(item => item.label === "pointer");
  assert.equal(pointer?.enrich, true);
  assert.equal(pointer?.detail, "Hand");
  assert.equal(pointer?.documentation?.includes("<img"), true);
  assert.equal(items.every(item => item.enrich === true), true);
});

test("cursor keywords are offered in a style attribute and a stylesheet, not elsewhere", async () => {
  const inAttribute = await cursors({ marked: "<div style=\"cursor: |\"></div>" });
  const inStylesheet = await cursors({
    marked: "a { cursor: | }",
    name: "a.css"
  });
  const inMarkup = await cursors({ marked: "<p>cursor: |</p>" });
  const otherProperty = await cursors({ marked: "<style>a { color: | }</style>" });
  assert.equal(inAttribute.length > 0, true);
  assert.equal(inStylesheet.length > 0, true);
  assert.deepEqual(inMarkup, []);
  assert.deepEqual(otherProperty, []);
});

test("icon names and color names enrich the IDE's rows", async () => {
  const glyphs = await spots({ marked: "<FontIcon glyph=\"|\" />" });
  const colors = await spots({ marked: "<Rectangle fill=\"|\" />" });
  assert.equal(glyphs.length > 0 && glyphs.every(item => item.enrich === true), true);
  assert.equal(colors.length > 0 && colors.every(item => item.enrich === true), true);
});

test("every glyph, color and font row has quick docs with the value's page and the prop's, each once", async () => {
  const kinds = [
    {
      marked: '<FontIcon glyph="|" />',
      label: "Save",
      page: "segoe-fluent-icons-font",
      prop: "fonticon.glyph"
    },
    {
      marked: '<Border background="|" />',
      label: "red",
      page: "windows.ui.color",
      prop: ".background"
    },
    {
      marked: '<FontIcon fontFamily="|" />',
      label: "Segoe UI",
      page: "media.fontfamily",
      prop: "fonticon.fontfamily"
    }
  ];
  for (const { marked, label, page, prop } of kinds) {
    const row = (await spots({ marked })).find(item => item.label === label);
    const documentation = row?.documentation ?? "";
    const urls = [...documentation.matchAll(/href="([^"]+)"/gu)].map(match => match[1]);
    assert.match(documentation, new RegExp(page, "u"));
    assert.match(documentation, new RegExp(prop, "u"));
    assert.equal(new Set(urls).size, urls.length);
  }
});

test("a font is offered once, merged into the IDE's own row of its name, and a FontIcon ranks the icon fonts first", async () => {
  const { text, offset } = withCaret('<FontIcon fontFamily="|" />');
  const items = await spotCompletion({
    text,
    path: DEPENDENT,
    offset,
    foreground: "#d4d4d4",
    listFamilies: async () => ["Consolas", "Segoe Fluent Icons", "Consolas"]
  });
  assert.deepEqual(items.map(item => item.label), ["Consolas", "Segoe Fluent Icons"]);
  assert.equal(items.every(item => item.enrich === true), true);
  assert.equal(items.find(item => item.label === "Segoe Fluent Icons")?.priority, 1);
  assert.equal(items.find(item => item.label === "Consolas")?.priority, undefined);
  assert.match(items.find(item => item.label === "Segoe Fluent Icons")?.documentation ?? "", /An icon font/u);
});

test("every row of every value source carries quick docs with a Learn link", async () => {
  async function valueRows(marked: string) {
    const { text, offset } = withCaret(marked);
    return valueCompletion({
      text,
      path: DEPENDENT,
      offset,
      foreground: "#d4d4d4"
    });
  }

  // One case per source: a new source joins this list, so it cannot ship rows without docs
  const sources = [
    {
      name: "glyphs",
      rows: await spots({ marked: '<FontIcon glyph="|" />' })
    },
    {
      name: "colors",
      rows: await spots({ marked: '<Border background="|" />' })
    },
    {
      name: "fonts",
      rows: await spots({ marked: '<TextBlock fontFamily="|" />' })
    },
    {
      name: "FluentGlyph members",
      rows: await spots({ marked: "<script>FluentGlyph.|</script>" })
    },
    {
      name: "SystemFont members",
      rows: await spots({ marked: "<script>SystemFont.|</script>" })
    },
    {
      name: "enum values",
      rows: await valueRows('<TextBlock textReadingOrder="|" />')
    },
    {
      name: "resources",
      rows: resources({ marked: "<style>.a { color: var(--|) }</style>" })
    },
    {
      name: "cursors",
      rows: await cursors({ marked: "<style>.a { cursor: | }</style>" })
    }
  ];
  for (const { name, rows } of sources) {
    const undocumented = rows.filter(row => !(row.documentation ?? "").includes("<a ")).map(row => row.label);
    assert.ok(rows.length > 0, `${name} offers nothing in its case`);
    assert.deepEqual(undocumented.slice(0, 3), [], `${name} rows without a linked doc`);
  }
});
