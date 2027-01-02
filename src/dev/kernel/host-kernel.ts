import { ClientKind, controlPipePrefix, DEV_CONTROL_VARIABLE, GenerationEvent, KERNEL_VERSION } from "./protocol.ts";
import type { Config, FromGeneration } from "./protocol.ts";
import type { Generation } from "./server-host.ts";
import { startServerGeneration } from "./server-host.ts";
import { createSwitchboard } from "./switchboard.ts";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * The small part of a dev run that never changes while the app runs: it owns
 * every line a runner has to the dev server (the switchboard), the named pipe
 * other processes connect on, the link dev workers start through and the dev
 * run file an app the OS starts reads. The dev server itself is a generation:
 * `requestServer` starts a new one, switches every line to it and ends the
 * old one, and a new one that fails leaves the old one serving.
 */
const SERVER_MODULE = "winui-svelte/dev/server-generation";
const GENERATION_FILE = path.join(import.meta.dirname, "..", "server", `generation${path.extname(import.meta.filename)}`);
const SNAPSHOT_LIMIT_MILLISECONDS = 10_000;
const BUILT_EXTENSION = ".js";

/** What `startHostKernel` takes. */
export interface HostKernelOptions {
  /** The folder of the app's sources. */
  readonly root: string;
  /** The app's Vite config. */
  readonly configFile?: string | undefined;
  /** The module the window loads first. */
  readonly first?: string | undefined;
  /** The app's own `isNative`, which the generation asks about files. */
  readonly isNative?: ((file: string) => boolean) | undefined;
  /** A named pipe on which processes the OS starts reach the server; the kernel listens, whichever generation serves. */
  readonly pipe?: string | undefined;
  /** The pipe the dev run file names; `pipe` by default. A run that only serves its own children leaves it out. */
  readonly publishesRunFile?: boolean | undefined;
  /** Whether the server runs on this thread: the app's opt-out of a thread of its own. */
  readonly isInThread?: boolean | undefined;
  /** Whether what a generation prints goes to stderr, since stdout is a host's protocol. */
  readonly isStdoutReserved?: boolean | undefined;
  /** Where to find the generation's module: a file, for a test that runs from source. */
  readonly generationFile?: string | undefined;
  /** Where the run's variables are published; this process's environment by default. */
  readonly environment?: NodeJS.ProcessEnv | undefined;
}

function say(line: string) {
  process.stderr.write(`[winui] ${line}\n`);
}

// The generation as the app's own install has it (a reinstalled package is found), else the one beside this file;
// a kernel that runs from source (a checkout's tests) keeps to its own, since an install's built generation would
// serve the app's modules by other rules than the kernel's code (the package folders it swaps are built ones)
function generationUrl({ root, generationFile }: {
  readonly root: string;
  readonly generationFile: string | undefined;
}) {
  if (generationFile !== undefined) {
    return pathToFileURL(generationFile).href;
  }

  const isBuilt = path.extname(import.meta.filename) === BUILT_EXTENSION;
  if (!isBuilt) {
    return pathToFileURL(GENERATION_FILE).href;
  }

  try {
    const resolved = createRequire(path.join(root, "package.json")).resolve(SERVER_MODULE);
    return pathToFileURL(resolved).href;
  } catch {
    return pathToFileURL(GENERATION_FILE).href;
  }
}

function withinLimit<T>({ promise, what }: {
  readonly promise: Promise<T>;
  readonly what: string;
}) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} did not answer in ${SNAPSHOT_LIMIT_MILLISECONDS / 1000} seconds`)), SNAPSHOT_LIMIT_MILLISECONDS);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

interface Started {
  readonly generation: Generation;
  readonly token: object;
  retire(): void;
}

/**
 * Starts the kernel and its first server generation.
 *
 * @param options - The app and how its server runs.
 * @returns The kernel: `addClient` for a runner's port, `requestServer` to replace the server, `onSaved` and `close`.
 */
export async function startHostKernel(options: HostKernelOptions) {
  const { root, environment = process.env } = options;
  const board = createSwitchboard({ say });
  const moduleUrl = generationUrl({
    root,
    generationFile: options.generationFile
  });
  // The processes of this run that have parts serve their control pipes under this name, for `winui part`
  environment[DEV_CONTROL_VARIABLE] = controlPipePrefix(root);
  const savedListeners = new Set<() => void>();
  // A generation that was replaced or failed says nothing more that counts
  const retired = new WeakSet<object>();
  // A generation that ended on its own: nothing can be asked of it, so the next starts without its snapshot
  const lost = new WeakSet<object>();
  let current: Started | undefined;
  let replacing: Promise<void> | undefined;
  let applying = Promise.resolve();
  let isAgain = false;
  let isClosed = false;
  const exitCodes: number[] = [];
  let unpublish: (() => void) | undefined;

  async function applyConfig({ variables, run }: Config) {
    Object.assign(environment, variables);

    if (run === undefined) {
      return;
    }

    const { writeDevRunFile } = await import("#src/dev/workers/dev-run-file.js");
    const runFile = run;
    function publish() {
      return writeDevRunFile({
        appId: runFile.appId,
        config: {
          ...runFile.config,
          control: environment[DEV_CONTROL_VARIABLE]
        },
        environment
      });
    }

    // A run file that cannot be written (another writer holds it) is no reason to end the run
    try {
      unpublish = publish();
    } catch (error) {
      say(`the dev run file was not written (${String(error)}); trying again`);
      try {
        unpublish = publish();
      } catch (retryError) {
        say(`the dev run file was not written: ${String(retryError)}`);
      }
    }
  }

  async function launch(snapshot: unknown) {
    const token = {};
    const holder: { generation?: Generation } = {};
    function onMessage(message: FromGeneration) {
      if (retired.has(token)) {
        return;
      }

      if (message.kind === GenerationEvent.REPLACE_ME) {
        requestServer(message.reason).catch((error: unknown) => say(String(error)));
      } else if (message.kind === GenerationEvent.SAVED) {
        for (const listener of savedListeners) {
          listener();
        }
      } else if (message.kind === GenerationEvent.CONFIG) {
        applying = applying.then(() => applyConfig(message));
      } else if (message.kind === GenerationEvent.IS_NATIVE) {
        holder.generation?.answerNative({
          question: message.question,
          isNative: options.isNative?.(message.file) === true
        });
      }
    }

    const generation = await startServerGeneration({
      data: {
        root,
        configFile: options.configFile,
        kernelVersion: KERNEL_VERSION,
        snapshot,
        hasNativeQuestion: options.isNative !== undefined,
        first: options.first,
        moduleServer: options.publishesRunFile === false ? undefined : options.pipe,
        childModuleServer: options.pipe
      },
      moduleUrl,
      isInThread: options.isInThread === true,
      isStdoutReserved: options.isStdoutReserved === true,
      onMessage
    });
    holder.generation = generation;
    void generation.ready.then(() => generation.exited).then(() => {
      const isUnexpected = !retired.has(token) && !isClosed;
      if (!isUnexpected) {
        return;
      }

      say("the dev server's thread ended on its own, so a new one starts");
      lost.add(token);
      return requestServer("the dev server ended");
    }).catch(() => undefined);
    return {
      token,
      generation,
      retire() {
        retired.add(token);
      }
    };
  }

  async function swap(reason: string) {
    const old = current;
    if (old === undefined) {
      return;
    }

    say(`the dev server is replaced (${reason})`);
    let started: Started | undefined;
    try {
      const isLost = lost.has(old.token);
      const snapshot = isLost ? undefined : await withinLimit({
        promise: old.generation.snapshot(),
        what: "the dev server"
      });
      started = await launch(snapshot);
      await started.generation.ready;
      await applying;
    } catch (error) {
      say(`the new dev server did not start, so the one before it goes on: ${error instanceof Error ? error.message : String(error)}`);
      started?.retire();
      await started?.generation.stop().catch(() => undefined);
      return;
    }

    current = started;
    started.generation.attached(board.switchTo(started.generation));
    old.retire();
    exitCodes.push(await old.generation.stop());
  }

  async function replace(reason: string) {
    do {
      isAgain = false;
      await swap(reason);
    } while (isAgain && !isClosed);
  }

  function requestServer(reason: string) {
    if (replacing !== undefined) {
      isAgain = true;
      return replacing;
    }

    replacing = replace(reason).finally(() => {
      replacing = undefined;
    });
    return replacing;
  }

  const closers: (() => Promise<void> | void)[] = [];
  async function closeLines() {
    for (const closer of closers) {
      await closer();
    }

    board.close();
  }

  // Open before the generation tells what the run file says: an app that reads the file connects at once, and only once
  // (what it asks before a generation serves, the switchboard keeps)
  if (options.pipe !== undefined) {
    const pipeModule = await import("#src/vite/dev/workers/module-pipe.js");
    closers.push(
      await pipeModule.serveModulePipe({
        name: options.pipe,
        open: environmentName => board.openLink(environmentName === pipeModule.ModuleEnvironmentName.WINDOW ? ClientKind.WINDOW : ClientKind.WORKER)
      })
    );
  }

  try {
    current = await launch(undefined);
    await current.generation.ready;
    await applying;
  } catch (error) {
    unpublish?.();
    await closeLines();
    throw error;
  }

  current.generation.attached(board.switchTo(current.generation));

  const { publishWorkerLink } = await import("#src/vite/dev/workers/link.js");
  closers.push(publishWorkerLink(() => board.openLink(ClientKind.WORKER)));

  return {
    /** Serves a runner on `port`, whose other end the runner holds. */
    addClient: board.addClient,
    /** Has a new server generation take over, once; what is asked meanwhile folds into one more. Resolves when the replacement is done. */
    requestServer,
    /** How each generation that was replaced ended (0 is a clean end). */
    exitCodes,
    /** Calls `listener` whenever a file of the app is saved; returns the function that stops it. */
    onSaved(listener: () => void) {
      savedListeners.add(listener);
      return () => savedListeners.delete(listener);
    },
    /** Ends the server, the lines and what the kernel published. */
    async close() {
      isClosed = true;
      await replacing?.catch(() => undefined);
      // The file goes first, so that no app reads the name of a pipe that is closed
      unpublish?.();
      await closeLines();
      await current?.generation.stop();
    }
  };
}
