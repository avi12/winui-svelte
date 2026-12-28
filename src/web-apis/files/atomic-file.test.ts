import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { atomicFile } from "./atomic-file.ts";

const WRITERS = 6;
const WRITES = 300;

test("writers of one file in parallel never find the temp file gone", async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-atomic-"));
  const file = path.join(folder, "run.json");
  const module = pathToFileURL(path.join(import.meta.dirname, "atomic-file.ts")).href;
  const code = `const { workerData } = require("node:worker_threads");
import(workerData.module).then(({ atomicFile }) => {
  const writer = atomicFile(workerData.file);
  for (let i = 0; i < workerData.count; i++) { writer.write(String(i)); }
});`;
  const workers = Array.from({ length: WRITERS }, () => new Worker(code, {
    eval: true,
    workerData: {
       module,
       file,
       count: WRITES 
    }
  }));
  const exits = await Promise.all(
                        workers.map(async (worker) => {
    const [exitCode] = await once(worker, "exit");
    return exitCode;
  })
                      );
  assert.deepEqual(exits, workers.map(() => 0));
  assert.deepEqual(readdirSync(folder), ["run.json"]);
});

test("a write that fails leaves no temp file", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-atomic-"));
  const file = path.join(folder, "dir");
  atomicFile(path.join(file, "x")).write("a");
  assert.throws(() => atomicFile(file).write("b"));
  assert.deepEqual(readdirSync(folder), ["dir"]);
});
