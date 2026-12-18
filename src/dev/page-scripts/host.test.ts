import { DEV_PAGE_SCRIPTS_ENV } from "#src/dev/attach/dev-variables.js";
import { onDevSwap, onDevSwapRolledBack } from "#src/dev/runtime/swap-report.js";
import type { DevSwapReport, DevSwapRollback } from "#src/dev/runtime/swap-report.js";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { attachPageScript } from "./host.ts";
import { fakeControl, scriptOf } from "./test-support/fake-control.ts";

const SETTLE_MILLISECONDS = 600;

test("a build injects the shipped code for the documents to come and runs it", async () => {
  const { control, injected } = fakeControl();
  const handle = await attachPageScript({
    webView: control,
    name: "overlay",
    code: scriptOf({
      outcome: "started",
      rebuilt: []
    }),
    log: () => undefined
  });
  assert.equal(injected.size, 1);
  handle.close();
  assert.equal(injected.size, 0);
});

test("a dev run swaps the page script on a change and reports it", async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-page-script-"));
  const file = path.join(folder, "overlay.js");
  writeFileSync(
    file, scriptOf({
    outcome: "started",
    rebuilt: []
  })
  );
  process.env[DEV_PAGE_SCRIPTS_ENV] = JSON.stringify({ overlay: file });
  const lines: string[] = [];
  const commits: DevSwapReport[] = [];
  const rollbacks: DevSwapRollback[] = [];
  const stopCommit = onDevSwap(report => commits.push(report));
  const stopRollback = onDevSwapRolledBack(rollback => rollbacks.push(rollback));
  const { control, injected } = fakeControl();
  const handle = await attachPageScript({
    webView: control,
    name: "overlay",
    code: "",
    log: line => lines.push(line)
  });

  writeFileSync(
    file, scriptOf({
    outcome: "swapped",
    rebuilt: ["store"]
  })
  );
  await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
  assert.equal(injected.size, 1);
  assert.deepEqual(commits[0]?.pageScripts?.map(({ rebuilt }) => rebuilt), [["store"]]);
  assert.match(lines.join("\n"), /page script overlay swapped, rebuilt store/u);

  writeFileSync(
    file, scriptOf({
    outcome: "rolled-back",
    rebuilt: [],
    error: "boom"
  })
  );
  await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
  assert.match(rollbacks[0]?.error.message ?? "", /page script overlay: boom/u);

  handle.close();
  stopCommit();
  stopRollback();
  delete process.env[DEV_PAGE_SCRIPTS_ENV];
  rmSync(folder, { recursive: true });
});

test("a script that does not parse is a rollback and never a drop", async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-page-script-"));
  const file = path.join(folder, "overlay.js");
  writeFileSync(file, "");
  process.env[DEV_PAGE_SCRIPTS_ENV] = JSON.stringify({ overlay: file });
  const rollbacks: DevSwapRollback[] = [];
  const stopRollback = onDevSwapRolledBack(rollback => rollbacks.push(rollback));
  const { control } = fakeControl();
  const handle = await attachPageScript({
    webView: control,
    name: "overlay",
    code: "",
    log: () => undefined
  });
  writeFileSync(file, "this is not ( javascript");
  await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
  assert.equal(rollbacks.length, 1);
  handle.close();
  stopRollback();
  delete process.env[DEV_PAGE_SCRIPTS_ENV];
  rmSync(folder, { recursive: true });
});
