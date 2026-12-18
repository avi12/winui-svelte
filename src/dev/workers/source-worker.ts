import { DEV_LINK_ENV, DEV_LINK_KEY } from "#src/vite/dev/workers/link.js";
import { parentPeer, portPeer } from "#src/vite/dev/workers/peers.js";
import { syncBuiltinESMExports } from "node:module";
import { pathToFileURL } from "node:url";
import workerThreads, { MessagePort } from "node:worker_threads";
import { z } from "zod";
import { DEV_PRELOAD_ENV } from "./preload.ts";

// The bootstrap of a dev worker thread or child process: it runs the entry
// named by its first argument. Behind the line its owner opened to the dev
// module server it loads the entry through a module runner, so a saved file
// swaps in place (`worker-runner.ts`) and the worker never ends for it.
// Without a line (the owner could not reach a dev module server) it runs the
// entry's source as Node loads it, and a saved file takes effect when the
// worker is started again; the owner has said so.

const entry = process.argv[2];
if (entry === undefined) {
  throw new Error("source-worker needs the entry to run");
}

// The entry sees itself as the script: argv is [executable, entry, ...its own arguments]
process.argv.splice(1, 1);

function isLinkedData(value: unknown): value is Record<typeof DEV_LINK_KEY, MessagePort> & { user: unknown } {
  return typeof value === "object" && value !== null && DEV_LINK_KEY in value && value[DEV_LINK_KEY] instanceof MessagePort;
}

// The entry reads its own `workerData`, so the line comes off it before the entry runs
function linkedPeer() {
  const { workerData } = workerThreads;
  if (isLinkedData(workerData)) {
    Object.defineProperty(workerThreads, "workerData", {
      value: workerData.user,
      configurable: true,
      writable: true
    });
    syncBuiltinESMExports();
    return portPeer(workerData[DEV_LINK_KEY]);
  }

  return process.env[DEV_LINK_ENV] === undefined ? undefined : parentPeer();
}

async function importFromSource(file: string) {
  const preloads = z.array(z.string()).parse(JSON.parse(process.env[DEV_PRELOAD_ENV] ?? "[]"));
  for (const specifier of preloads) {
    await import(specifier);
  }

  await import(pathToFileURL(file).href);
}

const peer = linkedPeer();
if (peer === undefined) {
  await importFromSource(entry);
} else {
  const { createWorkerModuleRunner } = await import("#src/vite/dev/workers/worker-runner.js");
  await createWorkerModuleRunner(peer).import(entry);
}
