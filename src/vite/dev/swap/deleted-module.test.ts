import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { mkdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";

// A real dev server and module runner: a module its importer stopped importing
// is forgotten, so deleting its file is no failed swap, and one imported again
// evaluates anew.

let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  harness = await startSwapHarness("deleted-module");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

interface Main {
  readonly value: number;
}

const IMPORTING = "import { helper } from \"./helper.js\";\nexport const value = helper;\n";

test("a module deleted after its importer dropped it is not swapped, and comes back when imported again", async () => {
  const helper = active().write({
    name: "helper.js",
    code: "export const helper = 1;\n"
  });
  const main = active().write({
    name: "main.js",
    code: IMPORTING
  });
  const loaded = await active().runner.import<Main>(main);
  assert.equal(loaded.value, 1);
  await active().edit({
    file: main,
    code: "export const value = 2;\n"
  });
  rmSync(helper);
  await active().settle();
  await active().edit({
    file: main,
    code: "export const value = 3;\n"
  });
  await active().settle();
  assert.equal(active().lines.some(line => line.includes("helper.js")), false);

  active().write({
    name: "helper.js",
    code: "export const helper = 4;\n"
  });
  await active().edit({
    file: main,
    code: IMPORTING
  });
  assert.equal(loaded.value, 4);
});

test("a module dropped and imported again swaps its next edit", async () => {
  const part = active().write({
    name: "part.js",
    code: "export const part = 1;\n"
  });
  const importingPart = "import { part } from \"./part.js\";\nexport const value = part;\n";
  const main = active().write({
    name: "dropping.js",
    code: importingPart
  });
  const loaded = await active().runner.import<Main>(main);
  assert.equal(loaded.value, 1);
  await active().settle();
  await active().edit({
    file: main,
    code: "export const value = 0;\n"
  });
  await active().settle();
  await active().edit({
    file: main,
    code: importingPart
  });
  assert.equal(loaded.value, 1);
  await active().settle();

  const reimported = await active().runner.import<{ readonly part: number }>(part);
  await active().edit({
    file: part,
    code: "export const part = 5;\n"
  });
  assert.equal(reimported.part, 5);
  assert.equal(active().lines.some(line => line.includes("hot-swap")), false, "no swap failed on the module's hot data");
});

test("a component that moved to another folder is not an error each time the window asks for its modules again", async () => {
  const { root } = active();
  const component = "<text-block class=\"title\" text=\"x\" />\n<style>\n  .title { font-size: 13px }\n</style>\n";
  const importing = (folder: string) => `import Part from "${folder}/Part.svelte";\nexport const value = Part.name;\n`;
  const part = active().write({
    name: "Part.svelte",
    code: component
  });
  const main = active().write({
    name: "user.js",
    code: importing(".")
  });
  await active().runner.import<object>(main);
  await active().settle();
  mkdirSync(path.join(root, "controls"));
  renameSync(part, path.join(root, "controls", "Part.svelte"));
  await active().edit({
    file: main,
    code: importing("./controls")
  });
  await active().settle();

  const written: string[] = [];
  const original = process.stderr.write;
  process.stderr.write = (chunk: string | Uint8Array) => {
    written.push(String(chunk));
    return true;
  };
  try {
    await active().revalidate();
  } finally {
    process.stderr.write = original;
  }

  assert.deepEqual(written, []);
});
