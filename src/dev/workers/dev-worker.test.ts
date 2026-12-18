import { devRegistry } from "#src/dev/runtime/dev-registry.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { test } from "node:test";
import { DEV_ENTRIES_ENV, devEntrySource } from "./dev-entries.ts";
import { DEV_RESTART_EXIT_CODE } from "./restart.ts";
import { spawnEntryProcess, spawnWorker } from "./spawn.ts";

const SETTLE_MILLISECONDS = 300;

function appWith(source: string) {
  const root = mkdtempSync(path.join(tmpdir(), "winui-dev-worker-"));
  mkdirSync(path.join(root, "src"));
  writeFileSync(path.join(root, "package.json"), "{\"type\":\"module\"}");
  const file = path.join(root, "src", "job.ts");
  writeFileSync(file, source);
  return {
    root,
    file
  };
}

test("an entry the dev run does not know reads as undefined", () => {
  assert.equal(
    devEntrySource({
     name: "audio",
     environment: {} 
  }), undefined
  );
  assert.equal(
    devEntrySource({
     name: "audio",
     environment: {
     [DEV_ENTRIES_ENV]: "{\"other\":\"x\"}" 
  } 
  }), undefined
  );
  assert.equal(
    devEntrySource({
     name: "audio",
     environment: {
     [DEV_ENTRIES_ENV]: "not json" 
  } 
  }), undefined
  );
  assert.equal(
    devEntrySource({
     name: "audio",
     environment: {
     [DEV_ENTRIES_ENV]: "{\"audio\":\"C:/a.ts\"}" 
  } 
  }), "C:/a.ts"
  );
});

test("outside a dev run the worker is the bundle", async () => {
  const { root } = appWith("");
  const bundled = path.join(root, "bundled.mjs");
  writeFileSync(bundled, "import { parentPort } from 'node:worker_threads'; parentPort.postMessage('bundle');");
  const worker = spawnWorker({
    entry: "job",
    url: new URL(`file:///${bundled.replaceAll("\\", "/")}`)
  });
  const [message] = await once(worker, "message");
  assert.equal(message, "bundle");
  await worker.terminate();
  rmSync(root, { recursive: true });
});

test("a dev worker runs the source and ends for a restart when a file it loaded changes", async () => {
  const { root, file } = appWith("import { parentPort } from 'node:worker_threads'; parentPort.postMessage('v1'); setInterval(() => {}, 1000);");
  process.env[DEV_ENTRIES_ENV] = JSON.stringify({ job: file });
  const worker = spawnWorker({
    entry: "job",
    url: "unused.js"
  });
  const [message] = await once(worker, "message");
  assert.equal(message, "v1");
  await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
  writeFileSync(file, "export const changed = true;");
  const [code] = await once(worker, "exit");
  assert.equal(code, DEV_RESTART_EXIT_CODE);
  assert.equal(devRegistry().staleWorkers.has("job"), true);
  devRegistry().staleWorkers.clear();
  delete process.env[DEV_ENTRIES_ENV];
  rmSync(root, { recursive: true });
});

test("a dev child process runs the source with its arguments and exits for a restart on a change", async () => {
  const { root, file } = appWith("process.stdout.write(process.argv.slice(2).join(','));");
  const child = spawnEntryProcess({
    entry: "host",
    url: "unused.js",
    args: ["a", "b"],
    env: {
      ...process.env,
      [DEV_ENTRIES_ENV]: JSON.stringify({ host: file })
    }
  });
  let output = "";
  child.stdout?.on("data", chunk => {
    output += String(chunk);
  });
  await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS * 2));
  assert.equal(output, "a,b");
  child.kill();
  rmSync(root, { recursive: true });
});
