import { attachExtension } from "#src/dev/extension/attach.js";
import { attachPageScript, devParts } from "#src/dev/page-scripts/host.js";
import { fakeControl, scriptOf } from "#src/dev/page-scripts/test-support/fake-control.js";
import { isDevRun } from "#src/dev/workers/dev-entries.js";
import { DEV_RUN_FILE_VERSION, devRunFilePath, writeDevRunFile } from "#src/dev/workers/dev-run-file.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { onDevRunChange } from "./follow-dev-run.ts";

const APP_ID = "late-demo";
const DEADLINE_MILLISECONDS = 10_000;
const SETTLE_MILLISECONDS = 900;
const root = mkdtempSync(path.join(tmpdir(), "winui-follow-"));
const saved = process.env["LOCALAPPDATA"];

function nextChange() {
  return Promise.race([
    new Promise<void>(resolve => {
      const stop = onDevRunChange(() => {
        stop();
        resolve();
      });
    }),
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("timed out")), DEADLINE_MILLISECONDS).unref();
    })
  ]);
}

function wait() {
  return new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
}

before(() => {
  // Only %LOCALAPPDATA% exists: the dev run folder appears with the first run
  process.env["LOCALAPPDATA"] = path.join(root, "local");
  mkdirSync(path.join(root, "local"));
  globalThis.__WINUI_APP_ID__ = APP_ID;
});

after(() => {
  globalThis.__WINUI_APP_ID__ = undefined;
  process.env["LOCALAPPDATA"] = saved;
  rmSync(root, {
    recursive: true,
    force: true
  });
});

test("a dev run started after the app is attached, and detached when its file goes", async () => {
  assert.equal(isDevRun(), false);
  const attached = nextChange();
  const remove = writeDevRunFile({
    appId: APP_ID,
    config: {
      entries: {
        job: "C:/app/job.ts"
      },
      extension: {
        buildDir: "C:/app/extension/dist",
        installDir: "C:/app/.extension"
      }
    }
  });
  await attached;
  assert.equal(isDevRun(), true);
  assert.equal(devParts.entry("job"), "C:/app/job.ts");
  assert.equal(devParts.extension()?.installDir, "C:/app/.extension");
  const detached = nextChange();
  remove();
  await detached;
  assert.equal(isDevRun(), false);
  assert.equal(devParts.entry("job"), undefined);
});

test("a page script swaps to the dev run's file when one starts, and keeps it when the run ends", async () => {
  const file = path.join(root, "overlay.js");
  writeFileSync(
    file,
    scriptOf({
      outcome: "swapped",
      rebuilt: ["store"]
    })
  );
  const lines: string[] = [];
  const { control, injected } = fakeControl();
  const shipped = scriptOf({
    outcome: "started",
    rebuilt: []
  });
  const handle = await attachPageScript({
    webView: control,
    name: "overlay",
    code: shipped,
    log: line => lines.push(line)
  });
  const attached = nextChange();
  const remove = writeDevRunFile({
    appId: APP_ID,
    config: {
      pageScripts: {
        overlay: file
      }
    }
  });
  await attached;
  await wait();
  assert.match(lines.join("\n"), /page script overlay swapped, rebuilt store/u);
  const live = [...injected.values()];
  assert.equal(live.length, 1);
  assert.notEqual(live[0], shipped);
  const detached = nextChange();
  remove();
  await detached;
  assert.match(lines.join("\n"), /the dev run ended; the page keeps the version it runs/u);
  assert.deepEqual([...injected.values()], live);
  handle.close();
  assert.equal(injected.size, 0);
});

test("an extension is copied and reloaded when a dev run starts after the app", async () => {
  const buildDir = path.join(root, "build");
  const installDir = path.join(root, "install");
  mkdirSync(buildDir);
  writeFileSync(path.join(buildDir, "manifest.json"), "{\"manifest_version\":3}");
  let reloads = 0;
  const handle = await attachExtension({
    buildDir,
    installDir,
    requestReload() {
      reloads += 1;
      return Promise.resolve();
    },
    log: () => undefined
  });
  assert.equal(existsSync(path.join(installDir, "manifest.json")), false);
  const attached = nextChange();
  const remove = writeDevRunFile({
    appId: APP_ID,
    config: {}
  });
  await attached;
  await wait();
  assert.equal(readFileSync(path.join(installDir, "manifest.json"), "utf8"), "{\"manifest_version\":3}");
  assert.equal(reloads, 1);
  const detached = nextChange();
  remove();
  await detached;
  writeFileSync(path.join(buildDir, "manifest.json"), "{\"manifest_version\":3,\"name\":\"next\"}");
  await wait();
  // Detached: the installed extension keeps the version it has
  assert.equal(readFileSync(path.join(installDir, "manifest.json"), "utf8"), "{\"manifest_version\":3}");
  handle.close();
});

test("a dev run whose process ended is detached at the next read", async () => {
  const publisher = spawn(process.execPath, ["-e", "setInterval(() => undefined, 1000)"]);
  await once(publisher, "spawn");
  const file = devRunFilePath({ appId: APP_ID });
  const attached = nextChange();
  writeFileSync(
    file, JSON.stringify({
    version: DEV_RUN_FILE_VERSION,
    pid: publisher.pid,
    entries: {}
  })
  );
  await attached;
  assert.equal(isDevRun(), true);
  publisher.kill();
  await once(publisher, "exit");
  assert.equal(isDevRun(), false);
  rmSync(file, { force: true });
});
