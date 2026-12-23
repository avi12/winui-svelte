import { WINDOW_ENVIRONMENT, winuiSvelte, WORKER_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import { packageCompiler } from "./compiler/package-compiler.ts";
import { runnerChannel, runnerClients } from "./hot-channel.ts";
import { LiveEvent } from "./live/events.ts";
import { missedWritesPlugin } from "./live/missed-writes.ts";
import { movedDependenciesPlugin } from "./live/moved-dependencies.ts";
import { packageBuildPlugin, packageBuilt } from "./live/package-build.ts";
import { externalVersions, liveFilesPlugin } from "./live/server.ts";
import { missingImportsPlugin } from "./swap/missing-imports.ts";
import { moduleEnvironment } from "./module-environment.ts";
import { createReloadTracker } from "./swap/state/reload-tracker.ts";
import { windowChannel } from "./window-channel.ts";
import { publishWorkerLink } from "./workers/link.ts";
import { ModuleEnvironmentName, serveModulePipe } from "./workers/module-pipe.ts";
import path from "node:path";
import type { MessagePort } from "node:worker_threads";
import { MessageChannel } from "node:worker_threads";
import type { HotPayload, InlineConfig, Plugin } from "vite";
import { createServer, mergeConfig } from "vite";

// A save that empties the file before it writes it (an editor, an agent's
// write) is seen first as an empty file: Vite's read of a changed file waits
// for it to be written out, so the update goes on once it has been
function settledReadPlugin() {
  const plugin: Plugin = {
    name: "winui:settled-read",
    hotUpdate: {
      order: "pre",
      async handler({ type, read }) {
        const isWritten = type !== "delete";
        if (isWritten) {
          await read();
        }
      }
    }
  };
  return plugin;
}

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
  /** The runner's end of this port is the window thread's; left out when the dev run opens no window (`startDev({ attach: true })`). */
  port?: MessagePort;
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
  /** Vite settings merged under the server's own: `vite` of winui.config.ts (`moduleServerConfig`). */
  config?: InlineConfig;
  /**
   * A named pipe (`\\.\pipe\...`) on which to serve the threads (`loadThreadModule`) and dev workers of an app
   * the dev run did not start, which finds it in the dev run file.
   */
  pipe?: string;
  /** The module the window loads first, as a path under `root`: compiled at once, while the window's thread starts its runtime. */
  first?: string;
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
  const clients = runnerClients(options.port);
  // Every worker thread and child process the app started, on the port its owner relays
  const workers = runnerClients();
  function revalidate() {
    clients.post({
      type: "custom",
      event: LiveEvent.REVALIDATE
    });
  }

  function revalidateWorkers() {
    workers.post({
      type: "custom",
      event: LiveEvent.REVALIDATE
    });
  }

  function onListen() {
    if (hasListened) {
      // Vite gave the server the new one's `close` in place of the one below
      closeAll();
      revalidate();
      revalidateWorkers();
    }

    hasListened = true;
  }

  const tracker = createReloadTracker();
  // A rebuild of the package is taken once it has finished, as one batch, by
  // the window and by the dev workers alike.
  function onAbandoned(files: readonly string[]) {
    process.stderr.write(
      `[vite] the package build that wrote ${files.length} file(s) never finished: the threads keep the code they had until a build finishes
`
    );
  }

  const compiler = packageCompiler();
  const windowBuild = packageBuildPlugin({
    environment: WINDOW_ENVIRONMENT,
    onBuilt(files) {
      process.stderr.write(
        `[vite] the package was rebuilt (${files.length} file(s)): the window takes it as one swap
`
      );
      void compiler.refresh().then(revalidate);
    },
    onAbandoned
  });
  const workersBuild = packageBuildPlugin({
    environment: WORKER_ENVIRONMENT,
    onBuilt() {
      void compiler.refresh().then(revalidateWorkers);
    },
    onAbandoned
  });
  // A changed external of a package build under way is taken once it has finished.
  const externals = externalVersions(() => {
    packageBuilt().then(revalidate, revalidate);
  });
  const server = await createServer(
                         mergeConfig(options.config ?? {}, {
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
    plugins: [
      settledReadPlugin(),
      missedWritesPlugin(),
      movedDependenciesPlugin(),
      missingImportsPlugin(),
      cause.plugin,
      liveFilesPlugin(tracker.dispatch),
      compiler.plugin,
      windowBuild,
      workersBuild,
      ...hasConfigFile ? [] : winuiSvelte()
    ],
    environments: {
      [WINDOW_ENVIRONMENT]: {
        dev: {
          preTransformRequests: true,
          createEnvironment: (name, config) => moduleEnvironment({
            name,
            config,
            channel: windowChannel({
              clients,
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
          preTransformRequests: true,
          createEnvironment: (name, config) => moduleEnvironment({
            name,
            config,
            channel: runnerChannel({
              clients: workers,
              onListen() {}
            }),
            isNative,
            versioned: externals.versioned
          })
        }
      }
    }
  } satisfies InlineConfig)
                       );
  if (options.first !== undefined) {
    void server.environments[WINDOW_ENVIRONMENT]?.warmupRequest(options.first);
  }

  function openWorkerLink() {
    const link = new MessageChannel();
    workers.attach(link.port1);
    return link.port2;
  }

  const withdrawLink = publishWorkerLink(openWorkerLink);
  function openWindowLink() {
    const link = new MessageChannel();
    clients.attach(link.port1);
    return link.port2;
  }

  const closePipe = options.pipe === undefined ? undefined : await serveModulePipe({
    name: options.pipe,
    open: environment => environment === ModuleEnvironmentName.WINDOW ? openWindowLink() : openWorkerLink()
  });
  options.port?.once("close", () => {
    withdrawLink();
    externals.close();
  });
  // Ends what the server holds beside Vite's own, whenever it is closed
  function closeAll() {
    const close = server.close.bind(server);
    server.close = async () => {
      withdrawLink();
      await closePipe?.();
      for (const port of workers.ports) {
        port.close();
      }

      await close();
    };
  }

  closeAll();
  // Read only: `reloadState` follows the swaps, and `awaitSwap()` resolves once none is in flight.
  return Object.assign(server, {
    reloadState: tracker.reloadState,
    awaitSwap: tracker.awaitSwap
  });
}
