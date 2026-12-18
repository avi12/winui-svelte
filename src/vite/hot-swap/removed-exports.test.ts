import { onDevSwap } from "#src/dev/runtime/swap-report.js";
import type { DevSwapReport } from "#src/dev/runtime/swap-report.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

// A swap that drops an export live code still binds is reported with its
// importers, and one nothing binds stays quiet.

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

test("a removed export an importer still binds is reported with the importer", async () => {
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
  reports.length = 0;

  await active().edit({
    file: library,
    code: "export function renamed() { return 1; }\nexport const shared = 3;\n"
  });

  const [{ unswappable = [] } = {}] = reports;
  const reasons = unswappable.map(({ reason }) => reason);
  assert.equal(reasons.length, 2);
  assert.ok(reasons.some(reason => reason.startsWith("restart needed: used removed, still referenced by") && reason.endsWith("importer.js")));
  assert.ok(reasons.some(reason => reason.startsWith("restart needed: unused removed, still referenced by")));
  assert.ok(unswappable.every(({ subject }) => subject === library));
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
