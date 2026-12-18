import { devRegistry } from "#src/dev/runtime/dev-registry.js";
import { isBun } from "#src/runtime/runtime-engine.js";
import type { SpawnOptions } from "node:child_process";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { WorkerOptions } from "node:worker_threads";
import { Worker } from "node:worker_threads";
import { devEntrySource } from "./dev-entries.ts";
import { DEV_PRELOAD_ENV } from "./preload.ts";
import { DEV_RESTART_EXIT_CODE } from "./restart.ts";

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

/**
 * Starts a worker thread for an entry the app declares in `build.entries`: in a
 * build, the entry's bundled file; in a dev run (`winui dev`, `startDev`), the
 * entry's source, run by a bootstrap that ends the thread cleanly when a file it
 * loaded changes. The owner starts a new thread at the next use, as it does
 * after a crash, so a save never reloads the app and a stream that was
 * running just ends. An entry the dev run does not know falls back to the
 * bundle, and so does Bun, which cannot restart a thread from its hooks.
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
  const isFromSource = sourceFile !== undefined && !isBun();
  if (!isFromSource) {
    return bundledWorker({
      url,
      source,
      ...options
    });
  }

  const { env, argv = [] } = options;
  if (!isEnvironment(env)) {
    throw new Error("a dev worker takes its preloads through `env`, so SHARE_ENV cannot be combined with `preload`");
  }

  const worker = new Worker(BOOTSTRAP, {
    ...options,
    env: environmentWith({
      preload,
      base: env ?? process.env
    }),
    argv: [sourceFile, ...argv]
  });
  worker.once("exit", code => {
    if (code === DEV_RESTART_EXIT_CODE) {
      devRegistry().staleWorkers.add(entry);
    }
  });
  return worker;
}

/**
 * Starts a child process for an entry the app declares in `build.entries` (the
 * browser's native-messaging host, say): in a build, `node <bundled file>`; in a
 * dev run, the same bootstrap as `spawnWorker`, which runs the entry from source
 * and exits with `DEV_RESTART_EXIT_CODE` when a file it loaded changed.
 *
 * @param options - The entry's name, its bundled `url`, the entry's `args`, `preload` and the `spawn` options.
 * @returns The process.
 */
export function spawnEntryProcess({ entry, url, args = [], preload = [], env = process.env, ...options }: SpawnEntryProcessOptions) {
  const sourceFile = devEntrySource({
    name: entry,
    environment: env
  });
  const isFromSource = sourceFile !== undefined && !isBun();
  const bundledFile = typeof url === "string" ? url : fileURLToPath(url);
  const command = isFromSource ? [BOOTSTRAP, sourceFile, ...args] : [bundledFile, ...args];
  return spawn(process.execPath, command, {
    ...options,
    env: isFromSource ? environmentWith({
      preload,
      base: env
    }) : env
  });
}
