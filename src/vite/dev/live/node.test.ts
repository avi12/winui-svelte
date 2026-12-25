import { isBun } from "#src/runtime/runtime-engine.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

// The dev threads of one process load the app's own native addons from one
// copy per version of the file, so a build can write the original and no
// thread meets the copy another one holds.

const ROOT = path.join(import.meta.dirname, "..", "..", "..", "..");
const BUILT_ADDON = path.join(ROOT, "callback-native", `winui-svelte-callback.win32-${process.arch}-msvc.node`);
const COPIES_FOLDER = path.join(tmpdir(), `winui-svelte-native-${process.pid}`);
const DEADLINE_MILLISECONDS = 20_000;
const THREADS = 3;

let folder = "";
let addon = "";
let script = "";
const workers = new Set<Worker>();

before(() => {
  folder = mkdtempSync(path.join(tmpdir(), "winui-live-node-"));
  addon = path.join(folder, "one.node");
  script = path.join(folder, "thread.mjs");
  copyFileSync(BUILT_ADDON, addon);
  // Appended bytes are no part of the image, and tell this run's file from an earlier one's
  appendFileSync(addon, String(Date.now()));
  const source = `import { createRequire } from "node:module";
import { parentPort } from "node:worker_threads";
const { installLiveNode } = await import(${JSON.stringify(pathToFileURL(path.join(import.meta.dirname, "node.ts")).href)});
installLiveNode();
installLiveNode();
const load = createRequire(import.meta.url);
parentPort.on("message", file => {
  delete load.cache[file];
  try {
    parentPort.postMessage(Object.keys(load(file)).length);
  } catch (error) {
    parentPort.postMessage(String(error));
  }
});
`;
  writeFileSync(script, source);
});

after(async () => {
  await Promise.all([...workers].map(worker => worker.terminate()));
  try {
    rmSync(folder, {
      recursive: true,
      force: true
    });
  } catch (error) {
    // Bun never unloads an addon, so the installed one stays locked until the process ends
    assert.equal(isBun(), true, String(error));
  }
});

function startThread() {
  const worker = new Worker(script);
  workers.add(worker);
  return worker;
}

async function load({ worker, file }: {
  worker: Worker;
  file: string;
}) {
  const answer = once(worker, "message", { signal: AbortSignal.timeout(DEADLINE_MILLISECONDS) });
  worker.postMessage(file);
  const [loaded]: unknown[] = await answer;
  return loaded;
}

function copies() {
  return readdirSync(COPIES_FOLDER);
}

test("threads that load the same addon share one copy, and a rebuilt one loads anew while the old one is held", async () => {
  const threads = Array.from({ length: THREADS }, startThread);
  const loads = threads.map(worker => load({
    worker,
    file: addon
  }));
  const loaded = await Promise.all(loads);
  for (const count of loaded) {
    assert.equal(typeof count, "number", String(count));
  }

  assert.equal(copies().length, 1);

  // As a build writes it: the original is not locked
  appendFileSync(addon, "rebuilt");
  const [first] = threads;
  assert.ok(first !== undefined);
  assert.equal(
    typeof await load({
      worker: first,
      file: addon
    }), "number"
  );
  assert.equal(copies().length, 2);
});

test("an installed addon loads where it is", async () => {
  const installed = path.join(folder, "node_modules", "addon");
  mkdirSync(installed, { recursive: true });
  const file = path.join(installed, "installed.node");
  copyFileSync(BUILT_ADDON, file);

  assert.equal(
    typeof await load({
      worker: startThread(),
      file
    }), "number"
  );
  assert.equal(copies().some(name => name.endsWith("installed.node")), false);
});

test("an addon that names a library beside it loads where it is, with that library", async () => {
  const beside = path.join(folder, "beside");
  mkdirSync(beside, { recursive: true });
  const file = path.join(beside, "beside.node");
  copyFileSync(BUILT_ADDON, file);
  appendFileSync(file, "Helper.dll");
  writeFileSync(path.join(beside, "helper.dll"), "");

  assert.equal(
    typeof await load({
      worker: startThread(),
      file
    }), "number"
  );
  assert.equal(copies().some(name => name.endsWith("beside.node")), false);
});

test("a dev thread that starts leaves the copies of a running process, and removes those of one that ended", async () => {
  const other = spawn(process.execPath, ["-e", "setInterval(() => undefined, 1000)"], {
    windowsHide: true,
    stdio: "ignore"
  });
  const running = path.join(tmpdir(), `winui-svelte-native-${other.pid}`);
  mkdirSync(running, { recursive: true });
  try {
    await load({
      worker: startThread(),
      file: addon
    });
    assert.equal(existsSync(running), true);
  } finally {
    other.kill();
  }

  await once(other, "exit");
  await load({
    worker: startThread(),
    file: addon
  });
  assert.equal(existsSync(running), false);
});
