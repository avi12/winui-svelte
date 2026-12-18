import { loadConfig } from "#src/config/load-config.js";
import path from "node:path";
import { DEV_ENTRIES_ENV, DEV_EXTENSION_ENV, DEV_PAGE_SCRIPTS_ENV } from "./dev-entries.ts";

function absolute({ root, files }: {
  readonly root: string;
  readonly files: Iterable<readonly [string, string]>;
}) {
  return JSON.stringify(Object.fromEntries([...files].map(([name, file]) => [name, path.resolve(root, file)])));
}

/**
 * Publishes what `winui.config.ts` declares for a dev run, as absolute paths
 * through the environment, so every worker thread and child process the run
 * starts finds it: the entries (`build.entries`), whose source a dev worker
 * runs, and the page scripts (`dev.pageScripts`), whose built file the dev run
 * watches, and the extension folders (`dev.extension`).
 *
 * @param root - The app's folder.
 * @param environment - Where to publish; this process's by default.
 */
export async function publishDevConfig({ root, environment = process.env }: {
  readonly root: string;
  readonly environment?: NodeJS.ProcessEnv;
}) {
  const { build, dev } = await loadConfig(root);
  environment[DEV_ENTRIES_ENV] = absolute({
    root,
    files: Object.entries(build?.entries ?? {})
  });
  environment[DEV_PAGE_SCRIPTS_ENV] = absolute({
    root,
    files: (dev?.pageScripts ?? []).map(({ name, file }) => [name, file])
  });
  const { extension } = dev ?? {};
  if (extension !== undefined) {
    environment[DEV_EXTENSION_ENV] = JSON.stringify({
      buildDir: path.resolve(root, extension.buildDir),
      installDir: path.resolve(root, extension.installDir)
    });
  }
}
