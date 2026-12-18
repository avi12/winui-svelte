import { onDevSwap, onDevSwapRolledBack } from "#src/dev/runtime/swap-report.js";
import type { DevSwapReport, DevSwapRollback } from "#src/dev/runtime/swap-report.js";
import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/plugin.js";
import { PACKAGE_RESTART_MESSAGE } from "#src/vite/hot-swap/runtime.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, test } from "node:test";

// A swap of a package module that would reset kept state is refused: a rollback with the reason, no commit.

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

test("a refused package swap fires the rollback with its reason and no commit", async () => {
  const file = active().write({
    name: "refused.js",
    code: "export const controls = new Map();\n"
  });
  await active().runner.import(file);
  reports.length = 0;
  rollbacks.length = 0;
  const logged = active().logged(new RegExp(PACKAGE_RESTART_MESSAGE, "u"));

  active().write({
    name: "refused.js",
    code: "export const controls = new Map([[\"seed\", 1]]);\n"
  });
  await logged;

  assert.equal(rollbacks.length, 1);
  assert.match(rollbacks[0]?.error.message ?? "", new RegExp(`${PACKAGE_RESTART_MESSAGE}: the initialiser of controls changed`, "u"));
  assert.equal(reports.length, 0);
});
