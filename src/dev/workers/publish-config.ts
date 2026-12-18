import { loadConfig } from "#src/config/load-config.js";
import path from "node:path";
import { devRunVariables } from "./dev-entries.ts";
import type { DevRunConfig } from "./dev-run-file.ts";
import { writeDevRunFile } from "./dev-run-file.ts";

function absolute({ root, files }: {
  readonly root: string;
  readonly files: Iterable<readonly [string, string]>;
}) {
  return Object.fromEntries([...files].map(([name, file]) => [name, path.resolve(root, file)]));
}

/**
 * Publishes what `winui.config.ts` declares for a dev run, as absolute paths:
 * the entries (`build.entries`), whose source a dev worker runs, the page
 * scripts (`dev.pageScripts`), whose built file the dev run watches, and the
 * extension folders (`dev.extension`). They go into the environment, so every
 * worker thread and child process the run starts finds them, and into the dev
 * run file of the app's id (`manifest.id`), so an app the OS starts finds
 * them too; the file names `moduleServer` when one is given, and is removed
 * when this process exits.
 *
 * @param root - The app's folder.
 * @param environment - Where to publish; this process's by default.
 * @param moduleServer - The named pipe on which the dev module server serves dev workers.
 */
export async function publishDevConfig({ root, environment = process.env, moduleServer }: {
  readonly root: string;
  readonly environment?: NodeJS.ProcessEnv;
  readonly moduleServer?: string;
}) {
  const { build, dev, manifest } = await loadConfig(root);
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
    ...extension !== undefined && {
      extension: {
        buildDir: path.resolve(root, extension.buildDir),
        installDir: path.resolve(root, extension.installDir)
      }
    }
  };
  // The processes this run starts reach the module server through their owner, never the pipe
  Object.assign(environment, devRunVariables(config));
  const appId = manifest?.id;
  if (appId !== undefined) {
    writeDevRunFile({
      appId,
      config: {
        ...config,
        ...moduleServer !== undefined && {
          moduleServer
        }
      },
      environment
    });
  }
}
