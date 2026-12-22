import type { Peer } from "#src/vite/dev/workers/link.js";
import { DEV_BUNDLED_ENV, DEV_BUNDLED_KEY, DEV_LINK_ENV, DEV_LINK_KEY, WORKER_LINK_TIMEOUT_MILLISECONDS } from "#src/vite/dev/workers/link.js";
import { hasEntryStarted } from "#src/dev/workers/entry-started.js";
import { parentPeer, portPeer } from "#src/vite/dev/workers/peers.js";
import { fellBackMessage, isLinkClosed } from "#src/vite/dev/workers/reports.js";
import { createRequire, syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { compileFunction, constants } from "node:vm";
import workerThreads, { MessagePort } from "node:worker_threads";
import { z } from "zod";
import { DEV_PRELOAD_ENV } from "./preload.ts";

// The bootstrap of a dev worker thread or child process: it runs the entry
// named by its first argument. Behind the line its owner opened to the dev
// module server it loads the entry through a module runner, so a saved file
// swaps in place (`worker-runner.ts`) and the worker never ends for it; when
// the entry does not load that way (the server is gone, it does not answer,
// the source fails), the worker tells its owner why and runs its bundle.
// Without a line (the owner could not reach a dev module server) it runs the
// entry's source as Node loads it, and a saved file takes effect when the
// worker is started again; the owner has said so.

const entry = process.argv[2];
if (entry === undefined) {
  throw new Error("source-worker needs the entry to run");
}

// The entry sees itself as the script: argv is [executable, entry, ...its own arguments]
process.argv.splice(1, 1);

const bundledSchema = z.object({
  url: z.string().optional(),
  source: z.string().optional()
});

/** What a linked worker runs when its source does not load. */
type Bundled = z.infer<typeof bundledSchema>;

function isLinkedData(value: unknown): value is Record<typeof DEV_LINK_KEY, MessagePort> & Record<typeof DEV_BUNDLED_KEY, unknown> & { user: unknown } {
  return typeof value === "object" && value !== null && DEV_LINK_KEY in value && value[DEV_LINK_KEY] instanceof MessagePort;
}

// The entry reads its own `workerData`, so the line comes off it before the entry
// runs, with the bundle to run instead and how to end the line after a fallback
function linked() {
  const { workerData } = workerThreads;
  if (isLinkedData(workerData)) {
    Object.defineProperty(workerThreads, "workerData", {
      value: workerData.user,
      configurable: true,
      writable: true
    });
    syncBuiltinESMExports();
    const port = workerData[DEV_LINK_KEY];
    const bundled = bundledSchema.safeParse(workerData[DEV_BUNDLED_KEY]);
    return {
      peer: portPeer(port),
      bundled: bundled.success ? bundled.data : {},
      close: () => port.close()
    };
  }

  const peer = process.env[DEV_LINK_ENV] === undefined ? undefined : parentPeer();
  return peer === undefined ? undefined : {
    peer,
    bundled: {
      url: process.env[DEV_BUNDLED_ENV]
    },
    // The IPC channel stays open (it may still carry the reason); abandoning the line already let it go
    close: undefined
  };
}

async function importFromSource(file: string) {
  const preloads = z.array(z.string()).parse(JSON.parse(process.env[DEV_PRELOAD_ENV] ?? "[]"));
  for (const specifier of preloads) {
    await import(specifier);
  }

  await import(pathToFileURL(file).href);
}

// The runner's view of the line, minus the owner's word that the server's end
// closed, which ends the wait instead; the first answer stops the clock
function watchedLine(peer: Peer) {
  const closed = Promise.withResolvers<string>();
  const answered = Promise.withResolvers<undefined>();
  let isAbandoned = false;
  const watched: Peer = {
    send: message => peer.send(message),
    hold: isHeld => peer.hold(isHeld && !isAbandoned),
    listen(handler) {
      peer.listen(message => {
        if (isAbandoned) {
          return;
        }

        // A background's import settles only when its `main` returns: one that runs goes on with the code it has
        const isRunning = isLinkClosed(message) && hasEntryStarted();
        if (isRunning) {
          return;
        }

        if (isLinkClosed(message)) {
          closed.resolve("the line to the dev module server closed before the entry loaded (its dev run has ended)");
          return;
        }

        answered.resolve(undefined);
        handler(message);
      });
    }
  };
  return {
    watched,
    closed: closed.promise,
    answered: answered.promise,
    // A late answer must not run the source beside the bundle
    abandon() {
      isAbandoned = true;
      peer.hold(false);
    }
  };
}

// Resolves undefined once the entry ran from source, or with why it did not
async function loadLinked({ peer, file }: { readonly peer: Peer; readonly file: string }) {
  const { watched, closed, answered, abandon } = watchedLine(peer);
  const { createWorkerModuleRunner } = await import("#src/vite/dev/workers/worker-runner.js");
  let timer: NodeJS.Timeout | undefined;
  const silent = new Promise<string>(resolve => {
    timer = setTimeout(() => resolve(`the dev module server did not answer within ${WORKER_LINK_TIMEOUT_MILLISECONDS} ms`), WORKER_LINK_TIMEOUT_MILLISECONDS);
  });
  const loaded = createWorkerModuleRunner(watched).import(file).then(
    () => undefined,
    (error: unknown) => `its source did not load: ${error instanceof Error ? error.message : String(error)}`
  );
  function stopClock() {
    clearTimeout(timer);
  }

  answered.then(stopClock, stopClock);
  const outcome = await Promise.race([loaded, closed, silent]);
  stopClock();

  if (outcome !== undefined) {
    abandon();
  }

  return outcome;
}

function bundledUrl(url: string) {
  return URL.canParse(url) && url.startsWith("file:") ? url : pathToFileURL(path.resolve(url)).href;
}

// The entry as a build runs it: its file, or the source an eval'd `Worker` runs
async function runBundled({ url, source }: Bundled) {
  if (source !== undefined) {
    const run = compileFunction(source, ["require"], {
      importModuleDynamically: constants.USE_MAIN_CONTEXT_DEFAULT_LOADER
    });
    run(createRequire(pathToFileURL(path.join(process.cwd(), "[worker eval]")).href));
    return;
  }

  if (url === undefined) {
    throw new Error("the dev worker's source did not load, and it has no bundle (`url` or `source`) to run instead");
  }

  await import(bundledUrl(url));
}

const line = linked();
if (line === undefined) {
  await importFromSource(entry);
} else {
  const failure = await loadLinked({
    peer: line.peer,
    file: entry
  });
  if (failure !== undefined) {
    line.peer.send(fellBackMessage(failure));
    line.close?.();
    await runBundled(line.bundled);
  }
}
