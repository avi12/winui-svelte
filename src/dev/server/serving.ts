import type { FromGeneration, GenerationData, ToGeneration } from "#src/dev/kernel/protocol.js";
import { GenerationEvent, KernelCommand } from "#src/dev/kernel/protocol.js";
import { devRunSetup, moduleServerConfig } from "#src/dev/workers/publish-config.js";
import { startModuleServer } from "#src/vite/dev/server.js";
import { catchUp } from "./file-stamps.ts";
import type { ServerSnapshot } from "./snapshot.ts";
import type { watchOwnFiles } from "./self-watch.ts";
import path from "node:path";
import type { MessagePort } from "node:worker_threads";

const APP_CONFIG_FILE = /^winui\.config\.[cm]?[jt]s$/u;

// Code the thread loads late (the lazy dev code is preloaded five seconds after the start) joins the watched files
const LATE_LOADS_MILLISECONDS = 8000;

/** What `serve` takes. */
interface ServeOptions {
  readonly data: GenerationData;
  readonly line: MessagePort;
  readonly post: (message: FromGeneration) => void;
  /** What the package files this thread loaded held, when it is a thread of its own. */
  readonly own: ReturnType<typeof watchOwnFiles> | undefined;
}

function isSnapshot(value: unknown): value is ServerSnapshot {
  return typeof value === "object" && value !== null && "served" in value && "externals" in value;
}

/**
 * Serves the runners the kernel hands this generation: starts the dev server,
 * tells the kernel what the dev run publishes, and answers it until it stops
 * the generation.
 */
export async function serve({ data, line, post, own }: ServeOptions) {
  const { root, configFile } = data;
  const stopped = Promise.withResolvers<void>();
  const questions = new Map<number, (isNative: boolean) => void>();
  let counter = 0;
  const inherited = isSnapshot(data.snapshot) ? data.snapshot : undefined;
  function replace(reason: string) {
    post({
      kind: GenerationEvent.REPLACE_ME,
      reason
    });
    return stopped.promise;
  }

  const server = await startModuleServer({
    root,
    ...await moduleServerConfig({
      root,
      configFile
    }),
    ...data.first !== undefined && {
       first: data.first 
    },
    ...inherited !== undefined && {
       inherited 
    },
    ...data.hasNativeQuestion && {
      isNativeLater: file => new Promise<boolean>(resolve => {
        counter += 1;
        questions.set(counter, resolve);
        post({
          kind: GenerationEvent.IS_NATIVE,
          question: counter,
          file
        });
      })
    },
    isLinkPublished: false,
    replace,
    hasOwnCodeChanged: files => own?.hasChanged(files) === true
  });
  // Vite restarts itself for its own config and its dependencies: a new generation does it, with new code
  Object.assign(server, { restart: () => replace("Vite's own config or dependencies changed") });
  // Vite watches what it serves, and it serves none of the package's own server code
  function watchOwnFiles() {
    server.watcher.add(own?.files() ?? []);
  }

  watchOwnFiles();
  setTimeout(watchOwnFiles, LATE_LOADS_MILLISECONDS).unref();
  const { variables, run } = await devRunSetup({
    root,
    moduleServer: data.moduleServer,
    childModuleServer: data.childModuleServer
  });
  post({
    kind: GenerationEvent.CONFIG,
    variables,
    ...run !== undefined && {
       run 
    }
  });
  // A new generation reads winui.config.ts again, and the kernel says why it replaced the server
  server.watcher.on("change", file => {
    if (APP_CONFIG_FILE.test(path.basename(file)) && path.dirname(file) === path.resolve(root)) {
      replace("winui.config.ts changed: its dev settings are read again").catch((error: unknown) => {
        process.stderr.write(`[winui] ${String(error)}\n`);
      });
    }
  });
  let isSaveTold = false;
  server.watcher.on("all", () => {
    if (!isSaveTold) {
      isSaveTold = true;
      queueMicrotask(() => {
        isSaveTold = false;
        post({ kind: GenerationEvent.SAVED });
      });
    }
  });

  // The watcher is still scanning, and says nothing of what was written since the server before this one knew a file
  if (inherited !== undefined) {
    catchUp({
      watcher: server.watcher,
      stamps: inherited.stamps
    });
  }

  async function stop() {
    await server.close();
    stopped.resolve();

    if (data.line === undefined) {
      process.exit(0);
    }

    line.close();
  }

  line.on("message", (message: ToGeneration) => {
    if (message.kind === KernelCommand.ATTACH_CLIENT) {
      server.attachClient(message);
    } else if (message.kind === KernelCommand.ATTACHED) {
      // A replacement: the runners have the old server's code, and this one's answers may differ
      if (inherited !== undefined) {
        void server.revalidate();
      }
    } else if (message.kind === KernelCommand.SNAPSHOT_REQUEST) {
      post({
        kind: GenerationEvent.SNAPSHOT,
        data: server.snapshot()
      });
    } else if (message.kind === KernelCommand.IS_NATIVE_ANSWER) {
      questions.get(message.question)?.(message.isNative);
      questions.delete(message.question);
    } else {
      void stop();
    }
  });
  post({ kind: GenerationEvent.READY });
}
