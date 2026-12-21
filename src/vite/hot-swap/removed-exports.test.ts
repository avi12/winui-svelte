import { onDevSwap } from "#src/dev/runtime/swap-report.js";
import type { DevSwapReport } from "#src/dev/runtime/swap-report.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, before, test } from "node:test";

// A swap that drops an export live code still binds is refused, the module
// keeping the code it had, and one nothing binds swaps quietly.

const reports: DevSwapReport[] = [];
let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  onDevSwap(report => reports.push(report));
  harness = await startSwapHarness("removed-exports");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

const LIBRARY_V1 = "export function used() { return 1; }\nexport function unused() { return 2; }\nexport const shared = 3;\n";

test("a swap that drops an export an importer still binds is refused, and the old code runs on", async () => {
  const library = active().write({
    name: "library.js",
    code: LIBRARY_V1
  });
  const importer = active().write({
    name: "importer.js",
    code: "import { used, shared } from \"./library.js\";\nimport * as library from \"./library.js\";\nexport const make = () => () => used() + shared + library.unused();\n"
  });
  const { make } = await active().runner.import<{ make: () => () => number }>(importer);
  const call = make();
  assert.equal(call(), 6);
  const refused = active().logged(/no longer exports used, which .*importer\.js still reads; unused, which .*importer\.js still reads/u);

  // As a save read before it is written out: every export gone
  writeFileSync(library, "export function renamed() { return 1; }\nexport const shared = 3;\n");
  await refused;

  assert.equal(call(), 6, "what the importer made still reads the exports it had");
});

test("a removed export nobody binds is not reported", async () => {
  const library = active().write({
    name: "quiet.js",
    code: LIBRARY_V1
  });
  const importer = active().write({
    name: "quiet-importer.js",
    code: "import { used } from \"./quiet.js\";\nexport const call = () => used();\n"
  });
  await active().runner.import(importer);
  reports.length = 0;

  await active().edit({
    file: library,
    code: "export function used() { return 1; }\n"
  });

  assert.equal(reports.length, 1);
  assert.deepEqual(reports[0]?.unswappable, []);
});
