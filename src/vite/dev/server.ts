import { WINDOW_ENVIRONMENT, winuiSvelte, WORKER_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import { packageCompiler } from "./compiler/package-compiler.ts";
import { runnerChannel, runnerClients } from "./hot-channel.ts";
import { createInstallTransaction } from "./live/dependencies/install-transaction.ts";
import { createInstallGate } from "./live/dependencies/install-gate.ts";
import { noteDeclared, settleInstall } from "./live/dependencies/install-wait.ts";
import { installedRootOf, manifestFolderAbove, OWN_PACKAGE_ROOT, ownPackageName } from "./live/dependencies/package-identity.ts";
import { scheduleHeldCopies } from "./live/dependencies/held-copies.ts";
import { isPackageBinding } from "./live/dependencies/package-bindings.ts";
import { changedBindingsLine, holdUnfit } from "./live/dependencies/own-package-fit.ts";
import { heldPackages, movedPackages } from "./live/dependencies/package-registry.ts";
import { supersessions } from "./live/dependencies/served-packages.ts";
import { heldLine } from "./live/dependencies/swap-policy.ts";
import { SwapEventKind } from "./swap/state/swap-state.ts";
import { urlVersions } from "./live/url-versions.ts";
import { missedWritesPlugin } from "./live/missed-writes.ts";
import { movedDependenciesPlugin } from "./live/moved-dependencies.ts";
import { packageBuildPlugin, packageBuilt } from "./live/package-build.ts";
import { externalVersions } from "./live/external-versions.ts";
import { liveFilesPlugin } from "./live/server.ts";
import { settledReadPlugin } from "./live/settled-read.ts";
import { coalesce } from "./swap/timing/coalesce.ts";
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
const REBUILT = "rebuilt";
const REBUILT_SETTLE_MILLISECONDS = 100;

// The watcher's ignore patterns for a root: each unwatched folder at any depth
// under it. Anchored to the root, so a root that itself sits in one of these
// folders (a git worktree) is still watched.
function unwatchedPatterns(root: string) {
  const base = root.replaceAll(path.sep, "/");
  return UNWATCHED_FOLDERS.flatMap(folder => [`${base}/${folder}/**`, `${base}/**/${folder}/**`]);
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

function reportError(error: unknown) {
  process.stderr.write(`[vite] ${String(error)}\n`);
}

// The folder of the app's manifest, which the dependencies it declares are installed beside
function manifestFolderOf(root: string) {
  return manifestFolderAbove(root) ?? root;
}

/**
 * Starts the dev server for a window's modules; the window thread's module runner loads from it.
 * The handle carries `reloadState` (phase, `lastError`, pending restart reasons) and `awaitSwap()` for tests and editors.
 */
export async function startModuleServer(options: ModuleServerOptions) {
  noteDeclared(manifestFolderOf(options.root));
  function isNative(file: string) {
    return isPackageBinding(file) || options.isNative?.(file) === true;
  }

  const hasConfigFile = options.configFile !== undefined;
  const cause = reloadCause();
  // A second listen is a restarted server on the same port.
  let hasListened = false;
  const clients = runnerClients(options.port);
  // Every worker thread and child process the app started, on the port its owner relays
  const workers = runnerClients();
  // Every thread takes a change of the package, or none does: a worker that cannot takes the window back too
  const transaction = createInstallTransaction({
    post(message) {
      clients.post(message);
      workers.post(message);
    },
    expected: () => clients.ports.size + workers.ports.size,
    packages() {
      supersessions();
      holdUnfit();
      return {
        moves: movedPackages(),
        held: heldPackages()
      };
    }
  });
  const saidHeld = new Set<string>();
  function reportHeld() {
    const packages = heldPackages();
    for (const line of [...packages.map(heldLine), changedBindingsLine() ?? []].flat().filter(text => !saidHeld.has(text))) {
      saidHeld.add(line);
      process.stderr.write(`[vite] ${line}\n`);
    }

    const isNews = packages.length > 0 || tracker.reloadState.held.length > 0;
    if (isNews) {
      tracker.dispatch({
        kind: SwapEventKind.HELD,
        packages
      });
    }
  }

  function applyEverywhere() {
    transaction.apply().then(({ isCommitted, failures }) => {
      reportHeld();

      if (!isCommitted) {
        process.stderr.write(`[vite] the change was not applied, so every thread goes on with the code it had: ${failures.join("; ")}\n`);
      }
    }, reportError);
  }

  // The window's and the workers' builds are one rebuild of the package: one change for every thread
  const rebuilt = coalesce<string>({
    delay: REBUILT_SETTLE_MILLISECONDS,
    flush: applyEverywhere
  });
  function takeRebuilt() {
    rebuilt.add(REBUILT);
  }

  function onListen() {
    if (hasListened) {
      // Vite gave the server the new one's `close` in place of the one below
      closeAll();
      applyEverywhere();
    }

    hasListened = true;
  }

  // A change of the dependencies starts the server again, once the install that made it is whole;
  // every change waits meanwhile, so that threads never read a package half written
  const closing = new AbortController();
  let isInstallUnderway = false;
  const requestServer = createInstallGate({
    hold: transaction.hold,
    settle: () => settleInstall({
      manifestFolder: manifestFolderOf(options.root),
      isUnderway: () => isInstallUnderway,
      signal: closing.signal
    }),
    restart() {
      isInstallUnderway = false;
      return server.restart();
    },
    signal: closing.signal
  });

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
      void compiler.refresh().then(takeRebuilt);
    },
    onAbandoned
  });
  const workersBuild = packageBuildPlugin({
    environment: WORKER_ENVIRONMENT,
    onBuilt() {
      void compiler.refresh().then(takeRebuilt);
    },
    onAbandoned
  });
  // A changed external of a package build under way is taken once it has finished, and one of an installed package once its install has
  const externals = externalVersions(folders => {
    const isInstall = [...folders].some(folder => installedRootOf(folder) !== null);
    if (isInstall) {
      isInstallUnderway = true;
      requestServer().catch(reportError);
      return;
    }

    packageBuilt().then(takeRebuilt, takeRebuilt);
  });
  const versioned = urlVersions({
    externals,
    isNative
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
      liveFilesPlugin({
        dispatch: tracker.dispatch,
        requestServer
      }),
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
              dispatch: tracker.dispatch
            }),
            isNative,
            versioned,
            dispatch: tracker.dispatch,
            onInstallResult: transaction.take
          })
        }
      },
      // The dev workers (`spawnWorker`) load their modules here, apart from the window's module graph
      [WORKER_ENVIRONMENT]: {
        // Compiled here also once it is installed, as a linked checkout is: Vite leaves what is in node_modules to Node,
        // so an install in place of a checkout would change every importer, and an entry that runs again opens twice
        resolve: {
          noExternal: [ownPackageName() ?? OWN_PACKAGE_ROOT]
        },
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
            versioned,
            onInstallResult: transaction.take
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
  const stopHeldCopies = scheduleHeldCopies();
  options.port?.once("close", () => {
    closing.abort();
    stopHeldCopies();
    withdrawLink();
    externals.close();
  });
  // Ends what the server holds beside Vite's own, whenever it is closed
  function closeAll() {
    const close = server.close.bind(server);
    server.close = async () => {
      closing.abort();
      stopHeldCopies();
      withdrawLink();
      externals.close();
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
