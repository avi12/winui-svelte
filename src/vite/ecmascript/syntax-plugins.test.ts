import { withHashbangAsComment } from "./hashbangs.ts";
import { lowerLoopUsing } from "./loop-using.ts";
import { lowerModuleUsing } from "./module-using.ts";
import type { ModuleSource } from "./module-source.ts";
import { rewriteTextImports, TextImportError } from "./text-imports.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAst } from "vite";

// What each plugin writes. That it then means the same is what scripts/javascript/syntax runs.

function written({ code, rewrite }: {
  code: string;
  rewrite: (source: ModuleSource) => { readonly code: string } | null;
}) {
  return rewrite({
    code,
    program: parseAst(code),
    id: "/module.js"
  })?.code ?? null;
}

test("a text import becomes Vite's import of a file's text, on as many lines", () => {
  const code = `import text from "./a.txt" with {
  type: "text"
};
export { default as note, default } from './b.md?v=1' with { "type": 'text' };
const later = () => import("./c.txt", { with: { type: "text" } });
const named = name => import(\`./help/\${name}.md\`, { "with": { "type": "text" } });
import data from "./a.json" with { type: "json" };
const other = import("./d.json", { with: { type: "json" } });
`;
  assert.equal(
    written({
    code,
    rewrite: rewriteTextImports
  }), `import text from "./a.txt?raw";


export { default as note, default } from "./b.md?v=1&raw";
const later = () => import("./c.txt?raw");
const named = name => import(\`./help/\${name}.md?raw\`);
import data from "./a.json" with { type: "json" };
const other = import("./d.json", { with: { type: "json" } });
`
  );
});

test("a module with no text import is left alone, and a path the build cannot know is an error", () => {
  assert.equal(
    written({
    code: "import data from \"./a.json\" with { type: \"json\" }; const type = \"text\";",
    rewrite: rewriteTextImports
  }), null
  );
  const code = "const text = import(path, { with: { type: \"text\" } });";
  assert.throws(() => written({
    code,
    rewrite: rewriteTextImports
  }), (error: unknown) => error instanceof TextImportError && error.position === code.indexOf("path"));
});

test("a build disposes a module's resources where the module ends", () => {
  assert.equal(
    written({
    code: "using first = open(1), second = (0, open)(2);\nexport const read = () => first;",
    rewrite: lowerModuleUsing
  }), `const __winuiUsing = new DisposableStack();
const first = __winuiUsing.use((open(1))), second = __winuiUsing.use(((0, open)(2)));
export const read = () => first;
__winuiUsing.dispose();
`
  );
});

test("beside an await using, a using still disposes by its own method", () => {
  const code = written({
    code: "await using slow = open();\nusing quick = open();",
    rewrite: lowerModuleUsing
  });
  assert.match(code ?? "", /^const __winuiUsing = new AsyncDisposableStack\(\);\nconst slow = __winuiUsing\.use\(\(open\(\)\)\);/u);
  assert.match(code ?? "", /const quick = __winuiUsing\.adopt\(new DisposableStack\(\), held => held\.dispose\(\)\)\.use\(\(open\(\)\)\);/u);
  assert.match(code ?? "", /\nawait __winuiUsing\.disposeAsync\(\);\n$/u);
});

test("a using inside a block or a function stays the engine's", () => {
  assert.equal(
    written({
    code: "{ using file = open(); }\nfunction read() { using file = open(); }",
    rewrite: lowerModuleUsing
  }), null
  );
});

test("the resource of a counting loop is declared around it, its label included", () => {
  assert.equal(
    written({
    code: "outer: for (using file = open(); more(); step()) { continue outer; }",
    rewrite: lowerLoopUsing
  }), "{ using file = open(); outer: for (; more(); step()) { continue outer; } }"
  );
  assert.equal(
    written({
    code: "for (using file of files) {}\nfor (let i = 0; i < 1; i++) {}",
    rewrite: lowerLoopUsing
  }), null
  );
});

test("a hashbang becomes a comment as long", () => {
  assert.equal(withHashbangAsComment("#!/usr/bin/env node\nrun();"), "///usr/bin/env node\nrun();");
  assert.equal(withHashbangAsComment("run();"), null);
});
