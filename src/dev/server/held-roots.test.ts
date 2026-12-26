import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { isBun } from "#src/runtime/runtime-engine.js";

// A thread that resolves svelte from a folder it is given gets that folder's svelte, whatever else is installed
test("a thread resolves a held package from the folder it is given", async () => {
  const folder = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-held-")));
  const held = path.join(folder, "held", "svelte");
  mkdirSync(held, { recursive: true });
  const manifest = {
    name: "svelte",
    version: "0.0.0-held",
    type: "module",
    exports: {
       ".": "./index.js" 
    }
  };
  writeFileSync(path.join(held, "package.json"), JSON.stringify(manifest));
  writeFileSync(path.join(held, "index.js"), "export const version = \"held\";\n");
  const worker = new Worker(
    `const { workerData, parentPort } = require("node:worker_threads");
import(workerData.module).then(async ({ resolveFromHeldRoots }) => {
  resolveFromHeldRoots({ svelte: workerData.held });
  const svelte = await import("svelte");
  parentPort.postMessage(svelte.version ?? "installed");
});`, {
      eval: true,
      workerData: {
        module: pathToFileURL(path.join(import.meta.dirname, "held-roots.ts")).href,
        held
      }
    }
  );
  try {
    const [answer] = await once(worker, "message");
    // Bun has no module hooks, so the thread keeps the package it was installed with (`resolveFromHeldRoots` returns false)
    assert.equal(answer, isBun() ? "installed" : "held");
  } finally {
    await worker.terminate();
    rmSync(folder, {
      recursive: true,
      force: true
    });
  }
});
