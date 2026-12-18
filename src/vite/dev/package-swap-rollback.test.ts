import { onDevSwap, onDevSwapRolledBack } from "#src/dev/runtime/swap-report.js";
import type { DevSwapReport, DevSwapRollback } from "#src/dev/runtime/swap-report.js";
import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, test } from "node:test";

// A swap of a package module that changed a kept initialiser commits, carries the state and says so in its report; one that throws rolls back.

const reports: DevSwapReport[] = [];
const rollbacks: DevSwapRollback[] = [];
let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  process.env[PACKAGE_FOLDERS_VARIABLE] = path.join(import.meta.dirname, "..", "..", "..", ".verify");
  onDevSwap(report => reports.push(report));
  onDevSwapRolledBack(rollback => rollbacks.push(rollback));
  harness = await startSwapHarness("package-rollback");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

test("a package swap with a changed initialiser commits and the report says the state was carried over", async () => {
  const file = active().write({
    name: "carried.js",
    code: "export const controls = new Map();\n"
  });
  const { controls } = await active().runner.import<{ controls: Map<string, number> }>(file);
  controls.set("kept", 1);
  reports.length = 0;
  rollbacks.length = 0;

  await active().edit({
    file,
    code: "export const controls = new Map([[\"seed\", 1]]);\n"
  });

  assert.equal(rollbacks.length, 0);
  assert.equal(controls.get("kept"), 1);
  assert.equal(reports.some(report => report.kept.some(({ name, how }) => name === "controls" && how !== undefined)), true);
});

test("a package swap that throws while it evaluates rolls back and leaves the kept state untouched", async () => {
  const file = active().write({
    name: "broken.js",
    code: "export const controls = new Map();\n"
  });
  const { controls } = await active().runner.import<{ controls: Map<string, number> }>(file);
  controls.set("kept", 1);
  reports.length = 0;
  rollbacks.length = 0;
  const logged = active().logged(/boom/u);

  active().write({
    name: "broken.js",
    code: "export const controls = new Map([[\"seed\", 1]]);\nthrow new Error(\"boom\");\n"
  });
  await logged;

  assert.equal(rollbacks.length, 1);
  assert.equal(reports.length, 0);
  assert.deepEqual([...controls], [["kept", 1]]);
});
