import { WINDOW_ENVIRONMENT, winuiSvelte, WORKER_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import { runnerChannel, runnerClients } from "./hot-channel.ts";
import { createInstallTransaction } from "./live/dependencies/install-transaction.ts";
import { ClientKind } from "#src/dev/kernel/protocol.js";
import type { ServerSnapshot } from "#src/dev/server/snapshot.js";
import { deliveredWritesPlugin } from "./live/delivered-writes.ts";
import { createStamps } from "#src/dev/server/file-stamps.js";
import { stampLoadedPlugin } from "./live/stamp-loaded.ts";
import { restoreServerState, serverState } from "#src/dev/server/snapshot.js";
import { createInstallGate } from "./live/dependencies/install-gate.ts";
import { noteDeclared, settleInstall } from "./live/dependencies/install-wait.ts";
import { installedRootOf, OWN_PACKAGE_ROOT, ownPackageName } from "./live/dependencies/package-identity.ts";
import { scheduleHeldCopies } from "./live/dependencies/held-copies.ts";
import { isPackageBinding } from "./live/dependencies/package-bindings.ts";
import { changedBindingsLine, holdUnfit } from "./live/dependencies/own-package-fit.ts";
import { heldPackages, movedPackages } from "./live/dependencies/package-registry.ts";
import { supersessions } from "./live/dependencies/served-packages.ts";
import { heldLine } from "./live/dependencies/swap-policy.ts";
import { SwapEventKind } from "./swap/state/swap-state.ts";
import { urlVersions } from "./live/url-versions.ts";
import { missedWritesPlugin } from "./live/missed-writes.ts";
import { analyzedWritesPlugin } from "./live/analyzed-writes.ts";
import { movedDependenciesPlugin } from "./live/moved-dependencies.ts";
import { packageBuildPlugin, packageBuilt } from "./live/package-build.ts";
import { externalVersions } from "./live/external-versions.ts";
import { liveFilesPlugin } from "./live/server.ts";
import { settledReadPlugin } from "./live/settled-read.ts";
import { coalesce } from "./swap/timing/coalesce.ts";
import { missingImportsPlugin } from "./swap/missing-imports.ts";
import { moduleEnvironment } from "./module-environment.ts";
import { createReloadTracker } from "./swap/state/reload-tracker.ts";
import { manifestFolderOf, onAbandoned, reloadCause, reportError, unwatchedPatterns } from "./server-support.ts";
import { windowChannel } from "./window-channel.ts";
import { publishWorkerLink } from "./workers/link.ts";
import { ModuleEnvironmentName, serveModulePipe } from "./workers/module-pipe.ts";
import type { MessagePort } from "node:worker_threads";
import { MessageChannel } from "node:worker_threads";
import type { InlineConfig } from "vite";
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
  /**
   * Whether Node loads the file itself; may ask another thread (the app's own `isNative` lives in the kernel's).
   * An answer is remembered, so the synchronous lookups that follow a fetch see it.
   */
  isNativeLater?: (file: string) => Promise<boolean>;
  /** What the server before this one handed over (`snapshot()`): the urls it served keep their versions. */
  inherited?: ServerSnapshot;
  /**
   * Has a new server take over, once whatever caused it is whole (a changed dependency, Vite's own config). Without it
   * the server restarts itself in place, as a server started on its own does.
   */
  replace?: (reason: string) => Promise<void>;
  /** Whether a finished build of the package changed code this server runs; it is then replaced instead of told to revalidate. */
  hasOwnCodeChanged?: (files: readonly string[]) => boolean;
  /** Whether the server publishes the link its dev workers' owner opens (the kernel's thread does, once a generation serves from a thread of its own). */
  isLinkPublished?: boolean;
}

const REBUILT = "rebuilt";
const REBUILT_SETTLE_MILLISECONDS = 100;

/**
 * Starts the dev server for a window's modules; the window thread's module runner loads from it.
 * The handle carries `reloadState` (phase, `lastError`, pending restart reasons) and `awaitSwap()` for tests and editors.
 */
export async function startModuleServer(options: ModuleServerOptions) {
  noteDeclared(manifestFolderOf(options.root));
  // What the thread that answers `isNativeLater` said of each file: the lookups after a fetch are synchronous
  const nativeAnswers = new Map<string, boolean>();
  function isNative(file: string) {
    return isPackageBinding(file) || options.isNative?.(file) === true || nativeAnswers.get(file) === true;
  }

  async function isNativeAsk(file: string) {
    const isAnswered = nativeAnswers.has(file) || options.isNativeLater === undefined;
    if (!isAnswered) {
      nativeAnswers.set(file, await options.isNativeLater?.(file) === true);
    }

    return isNative(file);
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
    return transaction.apply().then(({ isCommitted, failures }) => {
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
      applyEverywhere().catch(reportError);
    }

    hasListened = true;
  }

  // A change of the dependencies starts the server again, once the install that made it is whole;
  // every change waits meanwhile, so that threads never read a package half written
  const closing = new AbortController();
  let isInstallUnderway = false;
  let restartReason = "the dependencies changed";
  const gate = createInstallGate({
    hold: transaction.hold,
    settle: () => settleInstall({
      manifestFolder: manifestFolderOf(options.root),
      isUnderway: () => isInstallUnderway,
      signal: closing.signal
    }),
    restart() {
      isInstallUnderway = false;
      return options.replace === undefined ? server.restart() : options.replace(restartReason);
    },
    signal: closing.signal
  });
  function requestServer(reason: string) {
    restartReason = reason;
    return gate();
  }

  const tracker = createReloadTracker();
  // A rebuild of the package is taken once it has finished, as one batch, by
  // the window and by the dev workers alike.
  // A build that changed code this server runs is taken by a new server, which compiles with it
  function takeBuilt(files: readonly string[]) {
    const isOwnCodeChanged = options.hasOwnCodeChanged?.(files) === true;
    if (isOwnCodeChanged && options.replace !== undefined) {
      // No install is waited for: the package was rebuilt whole, which `packageBuilt` has seen
      options.replace("the package's own server code was rebuilt").catch(reportError);
      return;
    }

    takeRebuilt();
  }

  const windowBuild = packageBuildPlugin({
    environment: WINDOW_ENVIRONMENT,
    onBuilt(files) {
      process.stderr.write(
        `[vite] the package was rebuilt (${files.length} file(s)): the window takes it as one swap
`
      );
      takeBuilt(files);
    },
    onAbandoned
  });
  const workersBuild = packageBuildPlugin({
    environment: WORKER_ENVIRONMENT,
    onBuilt: takeBuilt,
    onAbandoned
  });
  // A changed external of a package build under way is taken once it has finished, and one of an installed package once its install has
  const externals = externalVersions(folders => {
    const isInstall = [...folders].some(folder => installedRootOf(folder) !== null);
    if (isInstall) {
      isInstallUnderway = true;
      requestServer("an installed package changed").catch(reportError);
      return;
    }

    packageBuilt().then(takeRebuilt, takeRebuilt);
  });
  if (options.inherited !== undefined) {
    restoreServerState({
      snapshot: options.inherited,
      externals
    });
  }

  const stamps = createStamps({ inherited: options.inherited?.stamps });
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
      stampLoadedPlugin(stamps),
      deliveredWritesPlugin(stamps),
      settledReadPlugin(),
      missedWritesPlugin(),
      analyzedWritesPlugin(),
      movedDependenciesPlugin(),
      missingImportsPlugin(),
      cause.plugin,
      liveFilesPlugin({
        dispatch: tracker.dispatch,
        requestServer
      }),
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
            isNative: isNativeAsk,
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
            isNative: isNativeAsk,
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

  function withdrawLinkIfPublished() {
    return options.isLinkPublished === false ? () => {} : publishWorkerLink(openWorkerLink);
  }

  const withdrawLink = withdrawLinkIfPublished();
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
      stamps.stop();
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
    awaitSwap: tracker.awaitSwap,
    /** Serves one more runner on `port` (the kernel's line to it), until the port closes. */
    attachClient({ environment, port }: {
      readonly environment: ClientKind;
      readonly port: MessagePort;
    }) {
      const isWindow = environment === ClientKind.WINDOW;
      (isWindow ? clients : workers).attach(port);
    },
    /** Has every thread take what this server answers (a replaced server's first act), all or none. */
    revalidate: applyEverywhere,
    /** Looks for the writes the server's watcher is too late for (a new watcher is blind for a while), telling the watcher's listeners of each. */
    watchStamps: () => stamps.watch(server.watcher),
    /** What the next server needs to go on from this one. */
    snapshot: () => serverState({
      externals,
      stamps: stamps.take({
        root: options.root,
        files: Object.values(server.environments).flatMap(({ moduleGraph }) => [...moduleGraph.fileToModulesMap.keys()])
      })
    })
  });
}
