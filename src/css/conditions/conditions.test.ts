import { readImportStatement } from "./imports/import-statement.ts";
import { type ImportedFile, inlineImports } from "./imports/inline-imports.ts";
import { rebaseUrls } from "./imports/rebase-urls.ts";
import { resolveSupports } from "./supports/resolve-supports.ts";
import { parseCss } from "#src/css/parse/syntax/parser.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// What is settled in the text of a stylesheet before its rules are read.

// A build that takes everything but a float.
function problemsOf(css: string) {
  return css.includes("float") ? ["float has no WinUI meaning"] : [];
}

test("an @supports is taken out at its own length, so every position stays", () => {
  const css = ".a {\n  @supports /* { */ (color: red) {\n    color: red\n  }\n  width: 1px;\n}\n@supports (float: left) {\n  .b { float: left }\n}";
  const { css: resolved, problems } = resolveSupports({
    css,
    problemsOf
  });
  assert.deepEqual(problems, []);
  assert.equal(resolved.length, css.length);
  assert.deepEqual(resolved.split("\n").map(line => line.trim()), [".a {", "", "color: red", ";", "width: 1px;", "}", "", "", ""]);
});

test("an @supports inside one that does not hold is never asked", () => {
  const asked: string[] = [];
  resolveSupports({
    css: "@supports (float: left) { @supports (width: 1px) { .a { width: 1px } } }",
    problemsOf(css) {
      asked.push(css);
      return problemsOf(css);
    }
  });
  assert.deepEqual(asked, [".x { float: left }"]);
});

test("an @import is a string or a url(), a layer, a condition and media queries", () => {
  assert.deepEqual(readImportStatement("url(\"./a b.css\") layer(base.cards) supports(display: grid) screen and (width > 1px)"), {
    specifier: "./a b.css",
    layer: "base.cards",
    supports: "(display: grid)",
    media: "screen and (width > 1px)"
  });
  assert.deepEqual(readImportStatement("'a.css' layer"), {
    specifier: "a.css",
    layer: "",
    supports: "",
    media: ""
  });
  assert.equal(readImportStatement("url(a.css)")?.specifier, "a.css");
  assert.equal(readImportStatement("layer(base)"), null);
});

function readerOf(files: Readonly<Record<string, string>>) {
  return {
    file: "/main.css",
    read({ specifier }: { specifier: string }) {
      const css = files[specifier];
      return css === undefined ? null : {
        id: specifier,
        file: `/${specifier}`,
        base: "./",
        css
      } satisfies ImportedFile;
    }
  };
}

test("an imported stylesheet stands in place of its @import, and a position finds its own file", () => {
  const { css, imports, problems, originOf } = inlineImports({
    css: "@import \"a.css\" layer(base); .m { width: 1px }\n.n { width: 2px }",
    reader: readerOf({
      "a.css": "@import \"b.css\";\n.a { width: 3px }",
      "b.css": ".b { width: 4px }"
    }),
    problemsOf
  });
  assert.deepEqual(problems, []);
  assert.deepEqual(imports.map(({ id, statement }) => [id, statement.layer]), [["a.css", "base"], ["b.css", null]]);
  const lines = css.split("\n");
  const places = [".m", ".n", ".a", ".b"].map(selector => {
    const index = lines.findIndex(line => line.includes(`${selector} {`));
    const { source, at } = originOf({
      line: index + 1,
      column: (lines[index] ?? "").indexOf(selector) + 1
    });
    return [source?.id ?? null, at.line, at.column];
  });
  assert.deepEqual(places, [[null, 1, 30], [null, 2, 1], ["a.css", 2, 1], ["b.css", 1, 1]]);
});

test("a file on the way to itself is brought once", () => {
  const { imports, problems } = inlineImports({
    css: "@import \"a.css\";",
    reader: readerOf({
      "a.css": "@import \"b.css\";",
      "b.css": "@import \"a.css\"; @import \"main.css\";",
      "main.css": ""
    }),
    problemsOf
  });
  assert.deepEqual(problems, []);
  assert.deepEqual(imports.map(({ id }) => id), ["a.css", "b.css"]);
});

test("what cannot be imported is a problem at its @import", () => {
  const { problems } = inlineImports({
    css: "@import \"none.css\";\n@import \"https://example.com/a.css\";\n@import;\n.a { width: 1px }\n@import \"a.css\";",
    reader: readerOf({ "a.css": "" }),
    problemsOf
  });
  assert.deepEqual(problems.map(({ at, message }) => [at.line, message.slice(0, message.indexOf(":"))]), [
    [1, "@import none.css"],
    [2, "@import https"],
    [3, "@import "],
    [5, "@import a.css must come before every other rule"]
  ]);
});

test("an import whose supports() does not hold reads nothing", () => {
  const { css, imports, problems } = inlineImports({
    css: "@import \"none.css\" supports(float: left);",
    reader: readerOf({}),
    problemsOf
  });
  assert.deepEqual([css.trim(), imports, problems], ["", [], []]);
});

test("a url() of an imported stylesheet is written from the importing one's folder", () => {
  const blocks = parseCss(".a { background-image: url(./a.png), url(\"https://example.com/b.png\") }\n@import 1 { .b { background-image: url(c.png) } }");
  rebaseUrls({
    blocks,
    base: "../shared/"
  });
  const [own, imported] = blocks;
  assert.equal(own?.kind === "rule" ? own.declarations[0]?.value : null, "url(\"../shared/a.png\"), url(\"https://example.com/b.png\")");
  const [inner] = imported?.kind === "at-rule" ? imported.children ?? [] : [];
  assert.equal(inner?.kind === "rule" ? inner.declarations[0]?.value : null, "url(c.png)");
});
