import { onDevSwap } from "#src/dev/runtime/swap-report.js";
import { DEV_ENTRIES_ENV, DEV_MODULE_SERVER_ENV, DEV_PAGE_SCRIPTS_ENV } from "#src/dev/attach/dev-variables.js";
import { attachDevRun } from "#src/dev/workers/dev-entries.js";
import { spawnWorker } from "#src/dev/workers/spawn.js";
import { startModuleServer } from "#src/vite/dev/server.js";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { MessageChannel } from "node:worker_threads";
import { connectModulePipe, ModuleEnvironmentName, serveModulePipe } from "./module-pipe.ts";
import { WORKER_SWAP_SKIP } from "#test/support/node-only.ts";

const SETTLE_MILLISECONDS = 600;
const DEADLINE_MILLISECONDS = 20_000;
const LINK_SLOT = Symbol.for("winui-svelte.dev.worker-link");
const COUNTER_V1 = "let count = 0;\nexport function next() {\n  count += 1;\n  return `v1:${count}`;\n}\n";
const COUNTER_V2 = "let count = 0;\nexport function next() {\n  count += 1;\n  return `v2:${count}`;\n}\n";
const THREAD_ENTRY = "import { parentPort } from 'node:worker_threads';\nimport { next } from './counter.ts';\nparentPort.on('message', () => parentPort.postMessage(next()));\n";

function pipeName(tag: string) {
  return `\\\\.\\pipe\\winui-svelte-dev-test-${tag}-${process.pid}`;
}

function within<TValue>(promise: Promise<TValue>) {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("timed out")), DEADLINE_MILLISECONDS).unref();
    })
  ]);
}

test("a message crosses the pipe both ways to the environment the connection asked for, undefined values kept", async () => {
  const name = pipeName("echo");
  const close = await serveModulePipe({
    name,
    open(environment) {
      const line = new MessageChannel();
      line.port1.on("message", message => line.port1.postMessage({
        echo: message,
        environment
      }));
      line.port1.unref();
      return line.port2;
    }
  });
  const port = connectModulePipe({
    name,
    environment: ModuleEnvironmentName.WINDOW
  });
  try {
    const reply = once(port, "message");
    port.postMessage({
      type: "custom",
      data: [1, undefined, "x".repeat(70_000)]
    });
    const [message] = await within(reply);
    assert.deepEqual(message, {
      echo: {
        type: "custom",
        data: [1, undefined, "x".repeat(70_000)]
      },
      environment: ModuleEnvironmentName.WINDOW
    });
  } finally {
    port.close();
    await close();
  }
});

test("an app the dev run did not start swaps a worker thread through the module server's pipe", { skip: WORKER_SWAP_SKIP }, async () => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-worker-pipe-")));
  mkdirSync(path.join(root, "src"));
  writeFileSync(path.join(root, "package.json"), "{\"type\":\"module\"}");
  const file = path.join(root, "src", "job.ts");
  const counter = path.join(root, "src", "counter.ts");
  writeFileSync(file, THREAD_ENTRY);
  writeFileSync(counter, COUNTER_V1);
  const name = pipeName("server");
  const link = new MessageChannel();
  const server = await startModuleServer({
    root,
    port: link.port1,
    pipe: name
  });
  // This process now plays the installed app: no module server of its own, only the published pipe
  Object.defineProperty(globalThis, LINK_SLOT, {
    value: undefined,
    configurable: true
  });
  const run = {
    entries: {
      job: file
    },
    moduleServer: name
  };
  assert.equal(attachDevRun(run), true);
  await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
  const worker = spawnWorker({
    entry: "job",
    url: "unused.js"
  });
  async function ask() {
    const reply = once(worker, "message");
    worker.postMessage("go");
    const [message] = await within(reply);
    return message;
  }

  try {
    assert.equal(await ask(), "v1:1");
    const report = new Promise(resolve => {
      const stop = onDevSwap(swap => {
        stop();
        resolve(swap.modules.map(module => path.basename(module)));
      });
    });
    const swapped = within(report);
    writeFileSync(counter, COUNTER_V2);
    assert.deepEqual(await swapped, ["counter.ts"]);
    assert.equal(await ask(), "v2:2");
  } finally {
    await worker.terminate();
    delete process.env[DEV_ENTRIES_ENV];
    delete process.env[DEV_PAGE_SCRIPTS_ENV];
    delete process.env[DEV_MODULE_SERVER_ENV];
    await server.close();
    link.port1.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});
