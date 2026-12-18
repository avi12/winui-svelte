import { DEV_ENTRIES_ENV, DEV_EXTENSION_ENV } from "#src/dev/attach/dev-variables.js";
import { onDevSwap, onDevSwapRolledBack } from "#src/dev/runtime/swap-report.js";
import type { DevSwapReport, DevSwapRollback } from "#src/dev/runtime/swap-report.js";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { attachExtension } from "./attach.ts";

const SETTLE_MILLISECONDS = 900;
// How long before the dev run an earlier run left its handoff
const HOURS_BEFORE_RUN = 9;
const SECONDS_PER_HOUR = 3600;

function wait() {
  return new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
}

function folders() {
  const root = mkdtempSync(path.join(tmpdir(), "winui-extension-"));
  const buildDir = path.join(root, "build");
  const installDir = path.join(root, "install");
  mkdirSync(buildDir);
  return {
    root,
    buildDir,
    installDir
  };
}

test("a settled build is copied, manifest included, and reloaded once", async () => {
  process.env[DEV_ENTRIES_ENV] = "{}";
  const { root, buildDir, installDir } = folders();
  writeFileSync(path.join(buildDir, "manifest.json"), "{\"v\":1}");
  writeFileSync(path.join(buildDir, "content.js"), "one");
  let reloads = 0;
  const lines: string[] = [];
  const commits: DevSwapReport[] = [];
  const stop = onDevSwap(report => commits.push(report));
  const handle = await attachExtension({
    buildDir,
    installDir,
    requestReload() {
      reloads += 1;
      return Promise.resolve();
    },
    log: line => lines.push(line)
  });
  assert.equal(readFileSync(path.join(installDir, "content.js"), "utf8"), "one");
  assert.equal(reloads, 0);

  writeFileSync(path.join(buildDir, "content.js"), "two");
  writeFileSync(path.join(buildDir, "manifest.json"), "{\"v\":2}");
  await wait();
  assert.equal(reloads, 1);
  assert.equal(readFileSync(path.join(installDir, "content.js"), "utf8"), "two");
  assert.equal(readFileSync(path.join(installDir, "manifest.json"), "utf8"), "{\"v\":2}");
  assert.deepEqual(commits[0]?.extension, {
    copied: 2,
    removed: 0
  });
  assert.match(lines.join("\n"), /extension reloaded \(2 copied\)/u);

  writeFileSync(path.join(buildDir, "content.js"), "two");
  await wait();
  assert.equal(reloads, 1);

  rmSync(path.join(buildDir, "content.js"));
  await wait();
  assert.equal(existsSync(path.join(installDir, "content.js")), false);
  assert.equal(reloads, 2);

  handle.close();
  stop();
  delete process.env[DEV_ENTRIES_ENV];
  rmSync(root, { recursive: true });
});

test("a reload that fails is a rollback with its reason", async () => {
  process.env[DEV_ENTRIES_ENV] = "{}";
  const { root, buildDir, installDir } = folders();
  writeFileSync(path.join(buildDir, "manifest.json"), "{}");
  const rollbacks: DevSwapRollback[] = [];
  const stop = onDevSwapRolledBack(rollback => rollbacks.push(rollback));
  const handle = await attachExtension({
    buildDir,
    installDir,
    requestReload: () => Promise.reject(new Error("the extension is not connected")),
    log: () => undefined
  });
  writeFileSync(path.join(buildDir, "manifest.json"), "{\"v\":2}");
  await wait();
  assert.match(rollbacks[0]?.error.message ?? "", /not connected/u);
  handle.close();
  stop();
  delete process.env[DEV_ENTRIES_ENV];
  rmSync(root, { recursive: true });
});

test("outside a dev run nothing is copied or watched", async () => {
  const { root, buildDir, installDir } = folders();
  writeFileSync(path.join(buildDir, "manifest.json"), "{}");
  const handle = await attachExtension({
    buildDir,
    installDir,
    requestReload: () => Promise.reject(new Error("never called")),
    log: () => undefined
  });
  assert.equal(existsSync(installDir), false);
  handle.close();
  rmSync(root, { recursive: true });
});

test("a handoff older than the dev run is never copied, and a fresh build equal to the installed one is a no-op", async () => {
  const { root, buildDir, installDir } = folders();
  const installed = {
    "manifest.json": "{\"version_name\":\"A\"}",
    "background.js": "A"
  };
  mkdirSync(installDir);
  const before = (Date.now() / 1000) - (HOURS_BEFORE_RUN * SECONDS_PER_HOUR);
  for (const [name, text] of Object.entries(installed)) {
    writeFileSync(path.join(installDir, name), text);
    writeFileSync(path.join(buildDir, name), text.replace("A", "B"));
    utimesSync(path.join(buildDir, name), before, before);
  }

  process.env[DEV_ENTRIES_ENV] = "{}";
  process.env[DEV_EXTENSION_ENV] = JSON.stringify({
    buildDir,
    installDir,
    startedAt: Date.now()
  });
  let reloads = 0;
  const commits: DevSwapReport[] = [];
  const stop = onDevSwap(report => commits.push(report));
  const handle = await attachExtension({
    requestReload() {
      reloads += 1;
      return Promise.resolve();
    },
    log: () => undefined
  });
  assert.equal(readFileSync(path.join(installDir, "manifest.json"), "utf8"), installed["manifest.json"]);

  // This run's build lands, and it is what is installed
  for (const [name, text] of Object.entries(installed)) {
    writeFileSync(path.join(buildDir, name), text);
  }

  await wait();
  for (const [name, text] of Object.entries(installed)) {
    assert.equal(readFileSync(path.join(installDir, name), "utf8"), text);
  }

  assert.equal(reloads, 0);
  assert.deepEqual(commits, []);

  handle.close();
  stop();
  delete process.env[DEV_ENTRIES_ENV];
  delete process.env[DEV_EXTENSION_ENV];
  rmSync(root, { recursive: true });
});
