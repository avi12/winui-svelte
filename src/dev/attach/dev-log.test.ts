import { isDevRun } from "#src/dev/workers/dev-entries.js";
import { DEV_RUN_FILE_VERSION, devRunFilePath, DevRunIgnored, inspectDevRun } from "#src/dev/workers/dev-run-file.js";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import type { DevLogEntry } from "./dev-log.ts";
import { onDevLog } from "./dev-log.ts";

const APP_ID = "@demo/app";
const root = mkdtempSync(path.join(tmpdir(), "winui-dev-log-"));
const environment = { LOCALAPPDATA: root };
const file = devRunFilePath({
  appId: APP_ID,
  environment
});

function reasonOf() {
  const inspected = inspectDevRun({
    appId: APP_ID,
    environment
  });
  return "ignored" in inspected ? inspected.ignored : undefined;
}

function publish(content: unknown) {
  mkdirSync(path.dirname(file), { recursive: true });
  rmSync(file, {
    recursive: true,
    force: true
  });
  writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
}

// The id of a process that has ended
function endedPid() {
  const { pid } = spawnSync(process.execPath, ["--eval", ""]);
  return pid ?? 0;
}

after(() => rmSync(root, {
  recursive: true,
  force: true
}));

test("each dev run a runtime ignores says why", () => {
  assert.deepEqual(reasonOf(), {
    reason: DevRunIgnored.NO_FILE,
    detail: "ENOENT",
    file
  });
  mkdirSync(file, { recursive: true });
  assert.equal(reasonOf()?.reason, DevRunIgnored.UNREADABLE);
  publish("{ not json");
  assert.equal(reasonOf()?.reason, DevRunIgnored.NOT_JSON);
  publish({
    version: DEV_RUN_FILE_VERSION + 1,
    pid: process.pid
  });
  assert.equal(reasonOf()?.reason, DevRunIgnored.VERSION);
  publish({
    version: DEV_RUN_FILE_VERSION,
    pid: "one"
  });
  assert.deepEqual(reasonOf()?.reason, DevRunIgnored.SCHEMA);
  assert.match(reasonOf()?.detail ?? "", /^pid: /u);
  const pid = endedPid();
  publish({
    version: DEV_RUN_FILE_VERSION,
    pid
  });
  assert.deepEqual(reasonOf(), {
    reason: DevRunIgnored.PROCESS_ENDED,
    detail: `pid ${pid}: ESRCH`,
    file
  });
  publish({
    version: DEV_RUN_FILE_VERSION,
    pid: process.pid,
    entries: {}
  });
  assert.equal(reasonOf(), undefined);
});

test("a process started without LOCALAPPDATA looks in its profile's Local AppData", () => {
  assert.equal(
    devRunFilePath({
      appId: APP_ID,
      environment: {
         USERPROFILE: root 
      }
    }), path.join(root, "AppData", "Local", "winui-svelte", "dev", "_demo_app.json")
  );
});

test("a bundle with an app id reports, once, the dev run it did not find", async () => {
  const saved = process.env["LOCALAPPDATA"];
  const entries: DevLogEntry[] = [];
  const stop = onDevLog(entry => entries.push(entry));
  const lonely = path.join(root, "lonely");
  mkdirSync(lonely);
  process.env["LOCALAPPDATA"] = lonely;
  globalThis.__WINUI_APP_ID__ = APP_ID;
  try {
    assert.equal(isDevRun(), false);
    assert.equal(isDevRun(), false);
  } finally {
    stop();
    globalThis.__WINUI_APP_ID__ = undefined;
    process.env["LOCALAPPDATA"] = saved;
  }

  assert.equal(entries.length, 1);
  assert.equal(entries[0]?.reason, DevRunIgnored.NO_FILE);
  assert.equal(
    entries[0]?.file, devRunFilePath({
    appId: APP_ID,
    environment: {
       LOCALAPPDATA: lonely 
    }
  })
  );
  assert.match(entries[0]?.message ?? "", /no dev run attached for @demo\/app: no dev run file at /u);
});

test("a bundle without an app id says it cannot look for a dev run", async () => {
  const runtime = pathToFileURL(path.join(import.meta.dirname, "..", "runtime", "index.ts")).href;
  const worker = new Worker(`
const { parentPort } = require("node:worker_threads");
import(${JSON.stringify(runtime)}).then(({ onDevLog, isDevRun }) => {
  onDevLog(entry => parentPort.postMessage(entry.reason));
  isDevRun();
});
`, {
    eval: true,
    env: Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("WINUI_DEV_"))),
    stderr: true
  });
  const [reason] = await once(worker, "message");
  await worker.terminate();
  assert.equal(reason, DevRunIgnored.NO_APP_ID);
});
