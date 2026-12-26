import { loadConfig } from "#src/config/load-config.js";
import type { DevThreadsConfig } from "#src/config/define-config.js";
import { discoverEntrypoints, Entrypoint } from "#src/vite/entrypoints/discover.js";
import path from "node:path";
import { DEV_MODULE_SERVER_ENV, DEV_THREADS_ENV, devRunVariables } from "#src/dev/attach/dev-variables.js";

import type { DevRunConfig } from "./dev-run-file.ts";
import { DevThread } from "./dev-run-file.ts";
import { writeDevRunFile } from "./dev-run-file.ts";

/** The environment variable that keeps the dev server on the main thread when it is `0`. */
const SERVER_THREAD_ENV = "WINUI_DEV_SERVER_THREAD";

function absolute({ root, files }: {
  readonly root: string;
  readonly files: Iterable<readonly [string, string]>;
}) {
  return Object.fromEntries([...files].map(([name, file]) => [name, path.resolve(root, file)]));
}

/** The files of the threads `loadThreadModule` loads, as absolute paths: the declared ones (`dev.threads`), or the `main` and `window` entrypoints. */
export function threadFiles({ root, threads }: { readonly root: string; readonly threads: DevThreadsConfig | undefined }) {
  const found = discoverEntrypoints(root);
  const mainThread = threads?.main ?? found[Entrypoint.MAIN];
  const uiThread = threads?.ui ?? found[Entrypoint.WINDOW];
  return {
    ...mainThread !== undefined && {
      [DevThread.MAIN]: path.resolve(root, mainThread)
    },
    ...uiThread !== undefined && {
      [DevThread.UI]: path.resolve(root, uiThread)
    }
  };
}

/**
 * The Vite config a dev module server serves an app's modules with: `vite`
 * of winui.config.ts and the config file (`configFile`, else `dev.configFile`).
 * The one source for every dev run and the runner-format build, so a build
 * and a later run answer the same modules.
 *
 * @returns What `startModuleServer` takes besides the root.
 */
export async function moduleServerConfig({ root, configFile }: { readonly root: string; readonly configFile?: string | undefined }) {
  const { dev, vite } = await loadConfig(root);
  const file = configFile ?? dev?.configFile;
  return {
    ...file !== undefined && {
       configFile: path.resolve(root, file) 
    },
    ...vite !== undefined && {
       config: vite 
    }
  };
}

/**
 * What `winui.config.ts` declares for a dev run, as absolute paths, and how it
 * reaches the run: the variables every worker thread and child process the
 * run starts finds it in (the entries (`build.entries`), whose source a dev
 * worker runs, the page scripts (`dev.pageScripts`), the extension folders
 * (`dev.extension`) and the threads (`dev.threads`, by default the `main` and
 * `window` entrypoints)), and the dev run file an app the OS starts finds it
 * in, which names `moduleServer` when one is given. It publishes nothing: the
 * process that owns the run does (`publishDevConfig`, the kernel).
 *
 * @param root - The app's folder.
 * @param moduleServer - The named pipe on which the dev module server serves threads and dev workers.
 * @param childModuleServer - The named pipe on which the dev module server serves the processes this run starts: their dev workers and their UI thread. Never in the dev run file, since an installed app would load its threads from it.
 * @returns The app's config as loaded, the variables, and the dev run file's content (absent when the app has no id).
 */
export async function devRunSetup({ root, moduleServer, childModuleServer }: {
  readonly root: string;
  readonly moduleServer?: string | undefined;
  readonly childModuleServer?: string | undefined;
}) {
  const loaded = await loadConfig(root);
  const { build, dev, manifest } = loaded;
  const { extension } = dev ?? {};
  const config: DevRunConfig = {
    entries: absolute({
      root,
      files: Object.entries(build?.entries ?? {})
    }),
    pageScripts: absolute({
      root,
      files: (dev?.pageScripts ?? []).map(({ name, file }) => [name, file])
    }),
    threads: threadFiles({
      root,
      threads: dev?.threads
    }),
    ...extension !== undefined && {
      extension: {
        buildDir: path.resolve(root, extension.buildDir),
        installDir: path.resolve(root, extension.installDir),
        startedAt: Date.now()
      }
    }
  };
  const variables: Record<string, string> = devRunVariables(config);
  if (childModuleServer !== undefined) {
    variables[DEV_MODULE_SERVER_ENV] = childModuleServer;
    // Not the main thread: the background already runs through a module runner,
    // and a second one beside it would hold a second copy of the app's modules
    variables[DEV_THREADS_ENV] = JSON.stringify(Object.fromEntries(Object.entries(config.threads ?? {}).filter(([name]) => name !== DevThread.MAIN)));
  }

  const appId = manifest?.id;
  return {
    config: loaded,
    variables,
    run: appId === undefined ? undefined : {
      appId,
      config: {
        ...config,
        ...moduleServer !== undefined && {
          moduleServer
        }
      } satisfies DevRunConfig
    }
  };
}

/**
 * Publishes a dev run in this process: its variables go into `environment`,
 * and the dev run file is written, and removed when this process exits. In a
 * dev run the kernel does this, on the main thread, once for the whole run
 * (`devRunSetup` is what a server generation computes).
 *
 * @param root - The app's folder.
 * @param environment - Where to publish; this process's by default.
 * @param moduleServer - The named pipe on which the dev module server serves threads and dev workers.
 * @param childModuleServer - The named pipe on which the dev module server serves the processes this run starts.
 * @returns The app's config, as loaded, and a function that removes the dev run file now.
 */
export async function publishDevConfig({ root, environment = process.env, moduleServer, childModuleServer }: {
  readonly root: string;
  readonly environment?: NodeJS.ProcessEnv;
  readonly moduleServer?: string;
  readonly childModuleServer?: string;
}) {
  const { config, variables, run } = await devRunSetup({
    root,
    moduleServer,
    childModuleServer
  });
  Object.assign(environment, variables);
  const unpublish = run === undefined ? undefined : writeDevRunFile({
    ...run,
    environment
  });
  return {
    config,
    unpublish: () => unpublish?.()
  };
}

/**
 * Whether a dev run serves from a thread of its own, which a new server
 * replaces while the app runs: the default. `dev.serverThread: false` in
 * winui.config.ts, or `WINUI_DEV_SERVER_THREAD=0`, keeps the server on the
 * main thread, as it was before.
 */
export async function isServerThreaded({ root, environment = process.env }: {
  readonly root: string;
  readonly environment?: NodeJS.ProcessEnv;
}) {
  if (environment[SERVER_THREAD_ENV] === "0") {
    return false;
  }

  const { dev } = await loadConfig(root);
  const hasOptOut = dev !== undefined && "serverThread" in dev && dev.serverThread === false;
  return !hasOptOut;
}
