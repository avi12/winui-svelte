import { noteUnswappable } from "#src/dev/runtime/swap-report.js";
import { isBun } from "#src/runtime/runtime-engine.js";
import type { SpawnOptions, StdioOptions } from "node:child_process";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { WorkerOptions } from "node:worker_threads";
import type { MessagePort } from "node:worker_threads";
import { MessageChannel, Worker } from "node:worker_threads";
import { devEntrySource } from "./dev-entries.ts";
import { DEV_BUNDLED_ENV, DEV_BUNDLED_KEY, DEV_LINK_ENV, DEV_LINK_KEY, openWorkerLink } from "#src/vite/dev/workers/link.js";
import { childPeer, portPeer } from "#src/vite/dev/workers/peers.js";
import { relayWorker } from "#src/vite/dev/workers/relay.js";
import { DEV_PRELOAD_ENV } from "./preload.ts";

/** Where an entry runs from when it is not run from source: its bundled file or an eval'd source. */
export interface BundledEntry {
  /** The file `build.entries` writes for the entry, as the caller finds it (`new URL("./audio-worker.js", import.meta.url)`). */
  readonly url?: URL | string | undefined;

  /** The source of a worker that is not a file (`new Worker(source, { eval: true })`); the library's own workers use it. */
  readonly source?: string | undefined;
}

/** What `spawnWorker` takes: the entry's name, where its bundle is, and the `Worker` options. */
export interface SpawnWorkerOptions extends WorkerOptions, BundledEntry {
  /** The name the app gave the entry in `build.entries` of `winui.config.ts`. */
  readonly entry: string;

  /** Modules a dev run imports before the entry runs from source: the app's path-alias hooks. */
  readonly preload?: readonly string[];
}

/** What `spawnEntryProcess` takes: the entry's name, where its bundle is, its arguments and the `spawn` options. */
export interface SpawnEntryProcessOptions extends SpawnOptions {
  readonly entry: string;
  readonly url: URL | string;
  readonly args?: readonly string[];
  readonly preload?: readonly string[];
}

const BOOTSTRAP = path.join(import.meta.dirname, `source-worker${path.extname(import.meta.filename)}`);

function bundledWorker({ url, source, ...options }: BundledEntry & WorkerOptions) {
  if (source !== undefined) {
    return new Worker(source, {
      ...options,
      eval: true
    });
  }

  if (url === undefined) {
    throw new Error("spawnWorker needs the bundled `url` (or a `source`) to start the entry in a build");
  }

  return new Worker(url, options);
}

function environmentWith({ preload, base }: { readonly preload: readonly string[]; readonly base: NodeJS.ProcessEnv }) {
  return preload.length === 0 ? base : {
    ...base,
    [DEV_PRELOAD_ENV]: JSON.stringify(preload)
  };
}

function isEnvironment(value: WorkerOptions["env"]): value is NodeJS.ProcessEnv | undefined {
  return typeof value !== "symbol";
}

const reportedLimits = new Set<string>();

// A limit is said once per entry, on stderr and in the next swap report
function noteLimit({ entry, reason }: {
  readonly entry: string;
  readonly reason: string;
}) {
  if (reportedLimits.has(entry)) {
    return;
  }

  reportedLimits.add(entry);
  noteUnswappable({
    subject: `${entry} worker`,
    reason
  });
  process.stderr.write(`the ${entry} worker does not hot swap: ${reason}\n`);
}

const NO_LINK = "no dev module server is reachable from the thread that starts it (or the stdio names its own ipc channel), so it runs the source as Node loads it, and a saved file takes effect when it is started again";
const BUN_LIMIT = "Bun has no module hooks to load the entry through the dev module server, so it runs its bundle, which a saved file does not change";

/**
 * Starts a worker thread for an entry the app declares in `build.entries`: in a
 * build, the entry's bundled file; in a dev run (`winui dev`, `startDev`), the
 * entry's source, loaded through a module runner whose line reaches the dev
 * module server, relayed by the thread that calls this. A saved file swaps in
 * place, as in the window: the thread keeps running and keeps its state, a
 * call that is running finishes on the code it started with, and the next call
 * runs the new code. Each swap is in the swap report (`onDevSwap`,
 * `onDevSwapRolledBack`).
 *
 * A worker whose source does not load from the dev run (its module server
 * gone, no answer within `WORKER_LINK_TIMEOUT_MILLISECONDS`, an error) says
 * why to `onDevLog` and the dev run's output and runs its bundle instead.
 *
 * Where a thread cannot be swapped it says so, once, and never restarts: Bun
 * runs the bundle, and a thread that cannot reach the dev module server (in a
 * process whose environment lacks the dev run's variables) runs the entry's
 * source as Node loads it, so a saved file takes effect when the worker is
 * started again. A thread or process the dev run started reaches it, and so
 * does a dev worker that starts another.
 *
 * ```ts
 * const worker = spawnWorker({
 *   entry: "audio-worker",
 *   url: new URL("./audio-worker.js", import.meta.url)
 * });
 * ```
 *
 * @param options - The entry's name, its bundle (`url`, or an eval'd `source`), `preload` and the `Worker` options.
 * @returns The thread.
 */
export function spawnWorker({ entry, url, source, preload = [], ...options }: SpawnWorkerOptions) {
  const sourceFile = devEntrySource({ name: entry });
  const bundled = {
    url,
    source,
    ...options
  };
  if (sourceFile === undefined) {
    return bundledWorker(bundled);
  }

  if (isBun()) {
    noteLimit({
      entry,
      reason: BUN_LIMIT
    });
    return bundledWorker(bundled);
  }

  const { env, argv = [], workerData, transferList = [] } = options;
  const server = openWorkerLink();
  if (server === undefined) {
    noteLimit({
      entry,
      reason: NO_LINK
    });

    if (!isEnvironment(env)) {
      throw new Error("a dev worker takes its preloads through `env`, so SHARE_ENV cannot be combined with `preload`");
    }

    return new Worker(BOOTSTRAP, {
      ...options,
      env: environmentWith({
        preload,
        base: env ?? process.env
      }),
      argv: [sourceFile, ...argv]
    });
  }

  const line = new MessageChannel();
  const worker = new Worker(BOOTSTRAP, {
    ...options,
    argv: [sourceFile, ...argv],
    workerData: {
      [DEV_LINK_KEY]: line.port2,
      // What it runs when its source does not load
      [DEV_BUNDLED_KEY]: {
        url: url instanceof URL ? url.href : url,
        source
      },
      user: workerData
    },
    transferList: [line.port2, ...transferList]
  });
  const endRelay = relayWorker({
    peer: portPeer(line.port1),
    server,
    entry
  });
  worker.once("exit", () => {
    endRelay();
    line.port1.close();
  });
  return worker;
}

type StdioEntry = Exclude<StdioOptions, string>[number];

function withIpc(stdio: StdioOptions | undefined) {
  const base: StdioEntry[] = ["pipe", "pipe", "pipe"];
  if (typeof stdio === "string") {
    return [stdio, stdio, stdio, "ipc"] satisfies StdioEntry[];
  }

  return [...stdio ?? base, "ipc"] satisfies StdioEntry[];
}

function isIpcTaken(stdio: StdioOptions | undefined) {
  return Array.isArray(stdio) && stdio.includes("ipc");
}

/**
 * Starts a child process for an entry the app declares in `build.entries` (the
 * browser's native-messaging host, say): in a build, `node <bundled file>`; in a
 * dev run, the same bootstrap as `spawnWorker`, which loads the entry through a
 * module runner whose line is the child's IPC channel, relayed to the dev
 * module server by the process that calls this. A saved file swaps in place and
 * the child keeps running. The child gets an `ipc` channel beside the stdio the
 * caller names, and its messages are tagged so the entry's own are left alone;
 * an app that names its own `ipc` channel, and Bun, run without the swap and
 * say so.
 *
 * @param options - The entry's name, its bundled `url`, the entry's `args`, `preload` and the `spawn` options.
 * @returns The process.
 */
export function spawnEntryProcess({ entry, url, args = [], preload = [], env = process.env, ...options }: SpawnEntryProcessOptions) {
  const sourceFile = devEntrySource({
    name: entry,
    environment: env
  });
  const bundledFile = typeof url === "string" ? url : fileURLToPath(url);
  function bundled() {
    return spawn(process.execPath, [bundledFile, ...args], {
      ...options,
      env
    });
  }

  if (sourceFile === undefined) {
    return bundled();
  }

  if (isBun()) {
    noteLimit({
      entry,
      reason: BUN_LIMIT
    });
    return bundled();
  }

  const server = isIpcTaken(options.stdio) ? undefined : openWorkerLink();
  if (server === undefined) {
    noteLimit({
      entry,
      reason: NO_LINK
    });
    return spawn(process.execPath, [BOOTSTRAP, sourceFile, ...args], {
      ...options,
      env: environmentWith({
        preload,
        base: env
      })
    });
  }

  return spawnLinkedProcess({
    entry,
    sourceFile,
    bundledFile,
    args,
    server,
    options: {
      ...options,
      env
    }
  });
}

/**
 * Runs `sourceFile` in a child process through a module runner whose line is
 * the child's IPC channel, relayed to the dev module server `server`: a saved
 * file swaps in place and the child keeps running. When the source does not
 * load, the child says why and runs `bundledFile` instead.
 *
 * @param options - The entry's name (for the log), its source and bundled files, the arguments after them, the line to the server and the `spawn` options.
 * @returns The process.
 */
export function spawnLinkedProcess({ entry, sourceFile, bundledFile, args, server, options }: {
  readonly entry: string;
  readonly sourceFile: string;
  readonly bundledFile: string;
  readonly args: readonly string[];
  readonly server: MessagePort;
  readonly options: SpawnOptions;
}) {
  const child = spawn(process.execPath, [BOOTSTRAP, sourceFile, ...args], {
    ...options,
    // Vite's invoke arguments may be undefined, which JSON would turn into null
    serialization: "advanced",
    stdio: withIpc(options.stdio),
    env: {
      ...options.env ?? process.env,
      [DEV_LINK_ENV]: "1",
      [DEV_BUNDLED_ENV]: bundledFile
    }
  });
  const endRelay = relayWorker({
    peer: childPeer(child),
    server,
    entry
  });
  child.once("exit", endRelay);
  return child;
}
