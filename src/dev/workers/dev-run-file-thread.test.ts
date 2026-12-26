import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { devRunFilePath, writeDevRunFile } from "./dev-run-file.ts";

const APP_ID = "@demo/app";

function localAppData() {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-dev-run-"));
  return {
    folder,
    environment: {
       LOCALAPPDATA: folder 
    }
  };
}

test("a worker thread that ends, as a replaced server generation does, leaves the dev run file and the main thread's exit removes it", async () => {
  const { folder, environment } = localAppData();
  const file = devRunFilePath({
    appId: APP_ID,
    environment
  });
  const worker = new Worker(
    `const { workerData } = require("node:worker_threads");
import(workerData.module).then(({ writeDevRunFile }) => {
  writeDevRunFile({ appId: workerData.appId, config: {}, environment: workerData.environment });
});`, {
      eval: true,
      // Not this process's environment, which an earlier test of the file may have left a dev run in
      env: environment,
      workerData: {
        module: pathToFileURL(path.join(import.meta.dirname, "dev-run-file.ts")).href,
        appId: APP_ID,
        environment
      }
    }
  );
  await once(worker, "exit");
  assert.equal(existsSync(file), true);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).pid, process.pid);
  // The main thread's own writer replaces it, once, and owns the removal
  const remove = writeDevRunFile({
    appId: APP_ID,
    config: {},
    environment
  });
  const listenersBefore = process.listenerCount("exit");
  writeDevRunFile({
    appId: APP_ID,
    config: {},
    environment
  });
  assert.equal(process.listenerCount("exit"), listenersBefore);
  remove();
  assert.equal(existsSync(file), false);
  rmSync(folder, { recursive: true });
});
