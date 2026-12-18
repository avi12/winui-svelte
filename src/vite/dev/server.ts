import { describeError, errorOf } from "#src/vite/compile/diagnostics.js";
import { WINDOW_ENVIRONMENT, winuiSvelte, WORKER_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import { runnerListeners } from "./hot-channel.ts";
import { LiveEvent } from "./live/events.ts";
import { externalVersions, liveFilesPlugin } from "./live/server.ts";
import { LOG_EVENT } from "./runner.ts";
import { createReloadTracker } from "./swap/state/reload-tracker.ts";
import { parseSwapResult, SWAP_RESULT_EVENT } from "./swap/state/swap-result.ts";
import type { SwapEvent } from "./swap/state/swap-state.ts";
import { SwapEventKind } from "./swap/state/swap-state.ts";
import { ATTACH_WORKER_TYPE, publishWorkerLink } from "./workers/link.ts";
import { workerChannel } from "./workers/worker-channel.ts";
import { serveWorkerPipe } from "./workers/worker-pipe.ts";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { MessageChannel, MessagePort } from "node:worker_threads";
import type { HotChannel, HotChannelClient, HotPayload, Plugin, ResolvedConfig } from "vite";
import { createServer, DevEnvironment } from "vite";
import type { FetchFunctionOptions } from "vite/module-runner";

/**
 * The development side of Svelte on WinUI: a Vite dev server, in-process and
 * with no HTTP server, that compiles a window's modules for a module runner
 * (`runner.ts`) on the window's thread and sends it hot updates, both over a
 * MessagePort. Components compile for the client with HMR and render through
 * the tree renderer; Svelte resolves to its browser build. The compile
 * settings are the plugin's (`plugin.ts`), from the app's Vite config or,
 * with none, the plugin's defaults.
 */
export interface ModuleServerOptions {
  /** The folder of the window's sources, which Vite serves and watches. */
  root: string;
  /** The runner's end of this port is the window thread's. */
  port: MessagePort;
  /**
   * Modules Node loads itself rather than Vite, besides the package's bindings
   * and its own import site of them: an app's own native modules.
   */
  isNative?: (file: string) => boolean;
  /**
   * The app's Vite config, whose plugins should include `winuiSvelte()`;
   * without one, the plugin's defaults serve.
   */
  configFile?: string;
  /**
   * A named pipe (`\\.\pipe\...`) on which to serve the dev workers of an app
   * the dev run did not start, which finds it in the dev run file.
   */
  workerPipe?: string;
}

// The package's import sites of the bindings (its own, and the generated
// components'), which Node must load itself. Without an extension: from
// source they are .ts, from the published package .js.
const packageBindingsSites = [
  path.join(import.meta.dirname, "..", "..", "winui"),
  path.join(import.meta.dirname, "..", "..", "components", "generated", "bindings")
];
// The bindings the package ships (copied there by the build), which are
// CommonJS that Node loads itself. From source and from the published package
// alike, dist/bindings sits three folders above this file.
const BUNDLED_BINDINGS_FOLDER = path.join(import.meta.dirname, "..", "..", "..", "dist", "bindings");
// Folders that hold no source the window loads, at any depth under the root
// (build output, cargo's target of a Tauri app's src-tauri, caches and
// coverage, the restored Windows App SDK, git worktrees of other branches,
// whether in .worktrees or in the .claude folder an agent session makes). The
// watcher opens a handle per file it finds: a Tauri app's target alone is
// tens of thousands of handles and hundreds of megabytes, and on a root with
// worktrees it is minutes of the server thread, in which no module is served.
const UNWATCHED_FOLDERS = [
  "dist", "target", ".cache", "coverage", ".winapp", ".worktrees", ".claude", ".verify", ".fallow", ".idea"
];
const queryOrHash = /[?#].*$/u;
const scriptExtension = /\.[cm]?[jt]s$/u;

// The watcher's ignore patterns for a root: each unwatched folder at any depth
// under it. Anchored to the root, so a root that itself sits in one of these
// folders (a git worktree) is still watched.
function unwatchedPatterns(root: string) {
  const base = root.replaceAll(path.sep, "/");
  return UNWATCHED_FOLDERS.flatMap(folder => [`${base}/${folder}/**`, `${base}/**/${folder}/**`]);
}

function isSameFile({ file, other }: {
  file: string;
  other: string;
}) {
  return path.relative(file, other) === "";
}

function isBundledBinding(file: string) {
  const relative = path.relative(BUNDLED_BINDINGS_FOLDER, file);
  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

function isPackageBindingsSite(file: string) {
  const withoutExtension = file.replace(queryOrHash, "").replace(scriptExtension, "");
  return packageBindingsSites.some(site => isSameFile({
    file: withoutExtension,
    other: site
  }));
}

// Vite's hot channel over a MessagePort: what the runner sends arrives as
// custom events (module fetches among them), and the server's updates go back.
// Vite asks for some full reloads without naming a file (a changed
// tsconfig.json); it does so while its watcher is still reporting the change.
function reloadCause() {
  let changed: string | undefined;
  function record(file: string) {
    changed = file;
    queueMicrotask(() => {
      changed = undefined;
    });
  }

  return {
    plugin: {
      name: "winui-svelte:reload-cause",
      configureServer({ watcher }) {
        // Ahead of Vite's own listeners, which send the reload at once
        for (const event of ["add", "change", "unlink"] as const) {
          watcher.prependListener(event, record);
        }
      }
    } satisfies Plugin,
    named(payload: HotPayload) {
      const file = changed;
      const isUnnamed = payload.type === "full-reload" && payload.triggeredBy === undefined;
      const isKept = !isUnnamed || file === undefined;
      if (isKept) {
        return payload;
      }

      return {
        ...payload,
        triggeredBy: file
      };
    }
  };
}

const APPLYING_PAYLOADS = new Set<string>(["update", "full-reload"]);

function isAttachMessage(message: unknown): message is {
  type: typeof ATTACH_WORKER_TYPE;
  port: MessagePort;
} {
  return typeof message === "object" && message !== null && "type" in message && message.type === ATTACH_WORKER_TYPE && "port" in message && message.port instanceof MessagePort;
}

function portChannel({ port, named, onListen, dispatch, attachWorker }: {
  port: MessagePort;
  onListen: () => void;
  dispatch: (event: SwapEvent) => void;
  attachWorker: (port: MessagePort) => void;
  named: (payload: HotPayload) => HotPayload;
}) {
  const listeners = runnerListeners();
  const client: HotChannelClient = {
    send: payload => port.postMessage(payload)
  };
  function receive(message: unknown) {
    if (isAttachMessage(message)) {
      attachWorker(message.port);
      return;
    }

    listeners.receive({
      message,
      client
    });
  }

  const channel: HotChannel = {
    // Only this process can reach the port.
    skipFsCheck: true,
    send(payload) {
      const isApplying = APPLYING_PAYLOADS.has(payload.type) || payload.type === "custom" && payload.event === LiveEvent.REVALIDATE;
      if (isApplying) {
        dispatch({ kind: SwapEventKind.STARTED });
      }

      port.postMessage(named(payload));
    },
    on: listeners.on,
    off: listeners.off,
    listen() {
      port.on("message", receive);
      onListen();
    },
    // A server that restarts itself (a changed config) closes the old channel and
    // opens a new one on the same port, so closing only stops listening. The port
    // is its owner's to close.
    close() {
      port.off("message", receive);
    }
  };
  return channel;
}

class ModuleEnvironment extends DevEnvironment {
  private readonly isNative: (file: string) => boolean;

  private readonly versioned: (url: string) => string;

  constructor({ name, config, channel, isNative, versioned, dispatch }: {
    /** The window reports each swap's result here; the workers' environment has none. */
    dispatch?: (event: SwapEvent) => void;
    versioned: (url: string) => string;
    name: string;
    config: ResolvedConfig;
    channel: HotChannel;
    isNative: (file: string) => boolean;
  }) {
    super(name, config, {
      hot: true,
      transport: channel
    });
    this.isNative = isNative;
    this.versioned = versioned;
    this.hot.on(LOG_EVENT, (line: string) => {
      process.stderr.write(`[vite] ${line}\n`);
    });
    this.hot.on(SWAP_RESULT_EVENT, (data: string) => {
      const result = parseSwapResult(data);
      if (result !== undefined) {
        dispatch?.({
          kind: SwapEventKind.FINISHED,
          result
        });
      }
    });
  }

  override async fetchModule(id: string, importer?: string, options?: FetchFunctionOptions) {
    const resolved = await this.pluginContainer.resolveId(id, importer);
    const file = resolved?.id.replace(queryOrHash, "");
    const isNativeFile = file !== undefined && this.isNative(file);
    if (isNativeFile) {
      return {
        externalize: this.versioned(pathToFileURL(file).href),
        type: "module"
      } as const;
    }

    // The runner only learns that a fetch failed; the developer needs the file
    // and line, here on the host's stderr.
    try {
      const fetched = await super.fetchModule(id, importer, options);
      return "externalize" in fetched ? {
        ...fetched,
        externalize: this.versioned(fetched.externalize)
      } : fetched;
    } catch (error) {
      process.stderr.write(`[vite] ${describeError(errorOf(error))}\n`);
      throw error;
    }
  }
}

/**
 * Starts the dev server for a window's modules; the window thread's module runner loads from it.
 * The handle carries `reloadState` (phase, `lastError`, pending restart reasons) and `awaitSwap()` for tests and editors.
 */
export async function startModuleServer(options: ModuleServerOptions) {
  function isNative(file: string) {
    return isBundledBinding(file) || isPackageBindingsSite(file) || options.isNative?.(file) === true;
  }

  const hasConfigFile = options.configFile !== undefined;
  const cause = reloadCause();
  // A second listen is a restarted server on the same port.
  let hasListened = false;
  function revalidate() {
    options.port.postMessage({
      type: "custom",
      event: LiveEvent.REVALIDATE
    });
  }

  function onListen() {
    if (hasListened) {
      revalidate();
    }

    hasListened = true;
  }

  const tracker = createReloadTracker();
  const workers = workerChannel();
  const externals = externalVersions(revalidate);
  const server = await createServer({
    configFile: options.configFile ?? false,
    root: options.root,
    appType: "custom",
    clearScreen: false,
    logLevel: "warn",
    server: {
      middlewareMode: true,
      ws: false,
      watch: {
        ignored: unwatchedPatterns(options.root)
      }
    },
    plugins: [cause.plugin, liveFilesPlugin(tracker.dispatch), ...hasConfigFile ? [] : winuiSvelte()],
    environments: {
      [WINDOW_ENVIRONMENT]: {
        dev: {
          createEnvironment: (name, config) => new ModuleEnvironment({
            name,
            config,
            channel: portChannel({
              port: options.port,
              named: cause.named,
              onListen,
              dispatch: tracker.dispatch,
              attachWorker: workers.attach
            }),
            isNative,
            versioned: externals.versioned,
            dispatch: tracker.dispatch
          })
        }
      },
      // The dev workers (`spawnWorker`) load their modules here, apart from the window's module graph
      [WORKER_ENVIRONMENT]: {
        dev: {
          createEnvironment: (name, config) => new ModuleEnvironment({
            name,
            config,
            channel: workers.channel,
            isNative,
            versioned: externals.versioned
          })
        }
      }
    }
  });
  function openWorkerLink() {
    const link = new MessageChannel();
    workers.attach(link.port1);
    return link.port2;
  }

  const withdrawLink = publishWorkerLink(openWorkerLink);
  const closePipe = options.workerPipe === undefined ? undefined : await serveWorkerPipe({
    name: options.workerPipe,
    open: openWorkerLink
  });
  options.port.once("close", () => {
    withdrawLink();
    externals.close();
  });
  const close = server.close.bind(server);
  // Read only: `reloadState` follows the swaps, and `awaitSwap()` resolves once none is in flight.
  return Object.assign(server, {
    reloadState: tracker.reloadState,
    awaitSwap: tracker.awaitSwap,
    async close() {
      withdrawLink();
      await closePipe?.();
      await close();
    }
  });
}
