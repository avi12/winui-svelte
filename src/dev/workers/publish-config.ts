import { loadConfig } from "#src/config/load-config.js";
import type { DevThreadsConfig } from "#src/config/define-config.js";
import { discoverEntrypoints, Entrypoint } from "#src/vite/entrypoints/discover.js";
import path from "node:path";
import { DEV_MODULE_SERVER_ENV, DEV_THREADS_ENV, devRunVariables } from "#src/dev/attach/dev-variables.js";
import type { DevRunConfig } from "./dev-run-file.ts";
import { DevThread } from "./dev-run-file.ts";
import { writeDevRunFile } from "./dev-run-file.ts";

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
 * Publishes what `winui.config.ts` declares for a dev run, as absolute paths:
 * the entries (`build.entries`), whose source a dev worker runs, the page
 * scripts (`dev.pageScripts`), whose built file the dev run watches, and the
 * extension folders (`dev.extension`) and the threads (`dev.threads`, by
 * default the `main` and `window` entrypoints). They go into the environment, so every
 * worker thread and child process the run starts finds them, and into the dev
 * run file of the app's id (`manifest.id`), so an app the OS starts finds
 * them too; the file names `moduleServer` when one is given, and is removed
 * when this process exits.
 *
 * @param root - The app's folder.
 * @param environment - Where to publish; this process's by default.
 * @param moduleServer - The named pipe on which the dev module server serves threads and dev workers.
 * @param childModuleServer - The named pipe on which the dev module server serves the processes this run starts: their dev workers and their UI thread. Never in the dev run file, since an installed app would load its threads from it.
 * @returns The app's config, as loaded, and a function that removes the dev run file now.
 */
export async function publishDevConfig({ root, environment = process.env, moduleServer, childModuleServer }: {
  readonly root: string;
  readonly environment?: NodeJS.ProcessEnv;
  readonly moduleServer?: string;
  readonly childModuleServer?: string;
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
  Object.assign(environment, devRunVariables(config));

  if (childModuleServer !== undefined) {
    environment[DEV_MODULE_SERVER_ENV] = childModuleServer;
    // Not the main thread: the background already runs through a module runner,
    // and a second one beside it would hold a second copy of the app's modules
    environment[DEV_THREADS_ENV] = JSON.stringify(Object.fromEntries(Object.entries(config.threads ?? {}).filter(([name]) => name !== DevThread.MAIN)));
  }

  const appId = manifest?.id;
  const unpublish = appId === undefined ? undefined : writeDevRunFile({
      appId,
      config: {
        ...config,
        ...moduleServer !== undefined && {
          moduleServer
        }
      },
      environment
    });
  return {
    config: loaded,
    unpublish: () => unpublish?.()
  };
}
