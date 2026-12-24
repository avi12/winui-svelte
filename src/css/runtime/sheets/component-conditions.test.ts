import { compileCssFileModule, compileSheetModule, SheetError, translateComponent } from "./sheet-module.ts";
import { resources } from "#src/css/runtime/sheets/sheet-module/test-support/fixtures.js";
import { atImport } from "#src/css/validate/imported-diagnostic.js";
import { validateComponent } from "#src/css/validate/validate.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

// `@supports` and `@import` in a component, whose markup and whose folder
// decide what they mean.

const FOLDER = mkdtempSync(path.join(tmpdir(), "winui-conditions-")).replaceAll("\\", "/");
const FILENAME = `${FOLDER}/ui/card.svelte`;
mkdirSync(`${FOLDER}/ui`);
mkdirSync(`${FOLDER}/shared`);

after(() => {
  rmSync(FOLDER, {
    recursive: true,
    force: true
  });
});

function save({ file, css }: {
  file: string;
  css: string;
}) {
  writeFileSync(`${FOLDER}/${file}`, css);
}

function inputOf(style: string) {
  return {
    filename: FILENAME,
    sheetId: "ui/card.svelte",
    resources,
    source: `<grid class="card"><border class="cell"></border></grid>\n<style>\n${style}\n</style>\n`
  };
}

function rulesOf(style: string) {
  const translation = translateComponent(inputOf(style));
  assert.deepEqual(translation?.diagnostics.filter(({ severity }) => severity === "error") ?? [], [], style);
  return (translation?.sheet?.rules ?? []).flatMap(({ classes, declarations, layer }) => declarations.map(({ property, value }) => [classes.filter(name => !name.startsWith("svelte-")).join("."), `${property}: ${value}`, layer ?? null]));
}

test("@supports in a component asks the build that sees its markup", () => {
  assert.deepEqual(rulesOf("@supports (align-items: center) and selector(.card > .cell) { .card > .cell { opacity: 0.5 } }"), [["wsc-1", "opacity: 0.5", null]]);
  assert.deepEqual(rulesOf("@supports at-rule(@scope) { .card { @supports (justify-content: center) { opacity: 0.5 } } }"), [["card", "opacity: 0.5", null]]);
  assert.deepEqual(rulesOf("@supports (width: 1rem) or (float: left) { .card { width: 1rem; float: left } }"), []);
});

test("what a condition leaves out is not reported, and one that cannot be read is", () => {
  assert.deepEqual(validateComponent(inputOf("@supports (width: 1rem) { .card { width: 1rem } }")), []);
  const [problem] = validateComponent(inputOf("  @supports card { .card { width: 1px } }"));
  assert.deepEqual([problem?.start.line, problem?.start.column, problem?.code], [3, 2, "unsupported-at-rule"]);
});

test("a resolution is right in a media query about one, and nowhere else", () => {
  assert.deepEqual(validateComponent(inputOf("@media (resolution >= 2dppx) and (min-resolution: 96dpi) { .card { opacity: 0.5 } }")), []);
  assert.deepEqual(validateComponent(inputOf("@media (width >= 2dppx) { .card { opacity: 0.5 } }")).map(({ code }) => code), ["unsupported-unit"]);
});

test("the selectors of an @supports that holds are matched against the markup, and none is called unused", () => {
  const translation = translateComponent(inputOf("@supports (opacity: 1) { .card .cell { opacity: 0.5 } }"));
  assert.deepEqual(translation?.diagnostics, []);
});

test("an imported stylesheet's rules come first, unscoped, in their layer", () => {
  save({
    file: "shared/theme.css",
    css: "@layer reset, theme;\n:root { --accent: #0af }\n.card { opacity: 0.1 }"
  });
  assert.deepEqual(rulesOf("@import \"../shared/theme.css\" layer(base);\n@layer app { .card { background-color: var(--accent) } }"), [
    ["card", "opacity: 0.1", 2],
    ["card", "background-color: var(--accent)", 3]
  ]);
});

test("an imported font is found from the component's folder", () => {
  save({
    file: "shared/font.css",
    css: "@font-face { font-family: Face; src: url(./Face.ttf) }"
  });
  assert.deepEqual(translateComponent(inputOf("@import \"../shared/font.css\";"))?.fontFaces, [{
    family: "Face",
    source: "../shared/Face.ttf"
  }]);
});

test("a problem in an imported stylesheet names that file, its line and its text", () => {
  save({
    file: "shared/broken.css",
    css: ".card { opacity: 1 }\n.card { opacity: 1;\n  float: left }"
  });
  const [problem] = validateComponent(inputOf("@import \"../shared/broken.css\";\n.card { opacity: 1 }"));
  assert.equal(problem?.filename, "shared/broken.css");
  assert.deepEqual([problem?.start.line, problem?.start.column], [3, 2]);
  assert.match(problem?.frame ?? "", /3: {3}float: left \}\n {5}\^+/u);
  assert.throws(() => compileSheetModule({
    ...inputOf("@import \"../shared/broken.css\";"),
    runtimeModule: "winui-svelte/css"
  }), (error: Error) => error instanceof SheetError && error.message.startsWith("shared/broken.css:3:3: float has no WinUI meaning"));
});

test("an editor is shown the problem of an imported stylesheet at the @import", () => {
  const { source, filename } = inputOf("  @import \"../shared/broken.css\";");
  const [first] = validateComponent(inputOf("  @import \"../shared/broken.css\";"));
  assert.ok(first);
  const shown = atImport({
    diagnostic: first,
    source,
    filename
  });
  assert.deepEqual([shown.filename, shown.start.line, shown.start.column], [filename, 3, 2]);
  assert.match(shown.message, /^shared\/broken\.css:3:3: float has no WinUI meaning/u);
});

test("a changed import is translated again, and so is one that was not there", () => {
  const style = "@import \"../shared/live.css\";";
  assert.match(translateComponent(inputOf(style))?.diagnostics[0]?.message ?? "", /there is no such file/u);
  save({
    file: "shared/live.css",
    css: ".card { opacity: 0.2 }"
  });
  assert.deepEqual(rulesOf(style), [["card", "opacity: 0.2", null]]);
  save({
    file: "shared/live.css",
    css: ".card { opacity: 0.3 }"
  });
  assert.deepEqual(rulesOf(style), [["card", "opacity: 0.3", null]]);
});

test("a stylesheet imports others, and tells which", () => {
  save({
    file: "shared/base.css",
    css: ".base { opacity: 0.5 }"
  });
  const { sheet, reads } = compileCssFileModule({
    filename: `${FOLDER}/shared/main.css`,
    source: "@import url(base.css);\n.main { opacity: 1 }",
    sheetId: "shared/main.css",
    resources,
    runtimeModule: "winui-svelte/css"
  });
  assert.deepEqual(sheet.rules.map(({ classes }) => classes), [["base"], ["main"]]);
  assert.deepEqual([...reads.keys()], [`${FOLDER}/shared/base.css`]);
});

test("a stylesheet the script imports lends the component its media names, layers and style properties", () => {
  save({
    file: "ui/names.css",
    css: "@layer reset, base;\n@custom-media --wide (width >= 600px);\n@property --kind { syntax: \"card | note\"; inherits: true; initial-value: note }"
  });
  const { sheet, diagnostics } = translateComponent({
    ...inputOf(""),
    source: "<script>\n  import \"./names.css\";\n</script>\n<grid class=\"card\"></grid>\n<style>\n  @layer base { @media (--wide) { .card { opacity: 1; --kind: card } } }\n</style>\n"
  }) ?? {};
  assert.deepEqual(diagnostics, []);
  assert.equal(sheet?.rules[0]?.layer, 1);
  assert.equal(sheet?.rules[0]?.media?.minWidth, 600);
  assert.deepEqual(sheet?.rules[0]?.customs, { "--kind": "card" });
});
