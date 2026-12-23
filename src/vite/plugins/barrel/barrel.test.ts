import { barrelImports } from "./barrel.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import type { ResolvedConfig } from "vite";
import { parseAst } from "vite";

// A named import from a barrel loads the module that declares the name, so a
// window that uses three controls does not fetch six hundred.

const BARREL_SPECIFIER = "winui-svelte/components";

function transformOf({ barrel, importer, code, command }: {
  barrel: string;
  importer: string;
  code: string;
  command: "serve" | "build";
}) {
  const plugin = barrelImports();
  // The hooks use only the command, parse and resolve of Rollup's contexts.
  plugin.configResolved.call(undefined as never, { command } as ResolvedConfig);
  const context = {
    parse: parseAst,
    resolve: () => Promise.resolve({ id: barrel })
  };
  // The plugin context is Rollup's; the hook uses only parse and resolve.
  return plugin.transform.call(context as never, code, importer);
}

async function withBarrel(check: (barrel: string) => Promise<void>) {
  const root = mkdtempSync(path.join(tmpdir(), "winui-barrel-"));
  mkdirSync(path.join(root, "generated"));
  writeFileSync(path.join(root, "generated", "A.js"), "export default 1;\n");
  writeFileSync(path.join(root, "generated", "B.js"), "export default 2;\n");
  writeFileSync(path.join(root, "generated", "index.js"), "export { default as A } from \"./A.js\";\nexport { default as B } from \"./B.js\";\n");
  writeFileSync(path.join(root, "values.js"), "export const value = 3;\nexport function helper() {}\n");
  const barrel = path.join(root, "index.js");
  writeFileSync(barrel, "export * from \"./generated/index.js\";\nexport * from \"./values.js\";\nexport { helper as aid } from \"./values.js\";\n");
  try {
    await check(barrel);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
}

test("a named import of a barrel becomes imports of the modules that declare the names", async () => {
  await withBarrel(async barrel => {
    const code = `import { A, value, aid as help } from "${BARREL_SPECIFIER}";\nuse(A, value, help);\n`;
    const result = await transformOf({
      barrel,
      importer: "/app/App.svelte",
      code,
      command: "serve"
    });
    const root = path.dirname(barrel).replaceAll("\\", "/");
    assert.ok(result !== null && result !== undefined && typeof result === "object");
    assert.equal(result.code, `import { default as A } from "${root}/generated/A.js"; import { value, helper as help } from "${root}/values.js";\nuse(A, value, help);\n`);
  });
});

const MAIN_SPECIFIER = "winui-svelte";

test("the package's main entry, which exports the controls too, is a barrel as well", async () => {
  await withBarrel(async barrel => {
    const root = path.dirname(barrel).replaceAll("\\", "/");
    const result = await transformOf({
      barrel,
      importer: "/app/App.svelte",
      code: `import { value } from "${MAIN_SPECIFIER}";\nuse(value);\n`,
      command: "serve"
    });
    assert.equal(result?.code, `import { value } from "${root}/values.js";\nuse(value);\n`);
  });
});

test("names exported again from a barrel come from the modules that declare them", async () => {
  await withBarrel(async barrel => {
    const root = path.dirname(barrel).replaceAll("\\", "/");
    const result = await transformOf({
      barrel,
      importer: "/app/parts.ts",
      code: `export { A as Button, value } from "${MAIN_SPECIFIER}";\n`,
      command: "serve"
    });
    assert.equal(result?.code, `export { default as Button } from "${root}/generated/A.js"; export { value } from "${root}/values.js";\n`);
  });
});

// What the code that the plugin wrote evaluates to, with each file's module standing in for it
async function evaluated({ code, root }: {
  code: string;
  root: string;
}) {
  const modules = code.replaceAll("import(", "load(");
  const loaded: string[] = [];
  function load(file: string) {
    loaded.push(path.posix.relative(root, file));
    return import(pathToFileURL(file).href);
  }

  const { runInThisContext } = await import("node:vm");
  // The code is this test's own
  const run: unknown = runInThisContext(`load => (async () => { ${modules} })()`);
  assert.ok(typeof run === "function");
  const value: unknown = await run(load);
  return {
    value,
    loaded
  };
}

const TAKEN_AS_THE_CODE_RUNS = {
  "taken apart where it is awaited": `const { A, aid: help, value } = await import("${MAIN_SPECIFIER}");\nreturn [A, help.name, value];\n`,
  "taken apart by a callback": `return import("${MAIN_SPECIFIER}").then(({ A, aid: help, value }) => [A, help.name, value]);\n`
};
for (const [form, code] of Object.entries(TAKEN_AS_THE_CODE_RUNS)) {
  test(`an import made as the code runs, ${form}, loads only the modules that declare the names`, async () => {
    await withBarrel(async barrel => {
      const root = path.dirname(barrel).replaceAll("\\", "/");
      const wrapped = `async function open() {\n${code}}\n`;
      const result = await transformOf({
        barrel,
        importer: "/app/window.ts",
        code: wrapped,
        command: "serve"
      });
      assert.ok(typeof result?.code === "string");
      const { value, loaded } = await evaluated({
        code: `${result.code}\nreturn open();`,
        root
      });
      assert.deepEqual(value, [1, "helper", 3]);
      assert.deepEqual(loaded, ["generated/A.js", "values.js", "values.js"]);
    });
  });
}

test("an import made as the code runs whose names cannot be told is left alone", async () => {
  await withBarrel(async barrel => {
    for (const code of [
      `const all = await import("${MAIN_SPECIFIER}");\n`,
      `const { value, ...rest } = await import("${MAIN_SPECIFIER}");\n`,
      `const { [name]: value } = await import("${MAIN_SPECIFIER}");\n`,
      `const { missing } = await import("${MAIN_SPECIFIER}");\n`,
      `await import("${MAIN_SPECIFIER}/window");\n`
    ]) {
      assert.equal(
        await transformOf({
          barrel,
          importer: "/app/window.ts",
          code,
          command: "serve"
        }), null, code
      );
    }
  });
});

test("a namespace import, a build and an unrelated module are left alone", async () => {
  await withBarrel(async barrel => {
    const namespace = `import * as all from "${BARREL_SPECIFIER}";\n`;
    const named = `import { A } from "${BARREL_SPECIFIER}";\n`;
    assert.equal(
      await transformOf({
        barrel,
        importer: "/app/a.js",
        code: namespace,
        command: "serve"
      }), null
    );
    assert.equal(
      await transformOf({
        barrel,
        importer: "/app/a.js",
        code: named,
        command: "build"
      }), null
    );
    assert.equal(
      await transformOf({
        barrel,
        importer: "/app/a.js",
        code: "import { A } from \"./other.js\";\n",
        command: "serve"
      }), null
    );
  });
});

test("a barrel written in TypeScript, with type exports, is read too", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "winui-barrel-"));
  try {
    writeFileSync(path.join(root, "A.ts"), "export default 1;\n");
    const barrel = path.join(root, "index.ts");
    writeFileSync(barrel, "export { default as A } from \"./A.ts\";\nexport type { Shape } from \"./shape.ts\";\n");
    const result = await transformOf({
      barrel,
      importer: "/app/App.svelte",
      code: `import { A } from "${BARREL_SPECIFIER}";\nuse(A);\n`,
      command: "serve"
    });
    assert.match(String(result?.code), /A\.ts/u);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});
