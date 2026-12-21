import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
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
