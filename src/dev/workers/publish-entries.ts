import { loadConfig } from "#src/config/load-config.js";
import path from "node:path";
import { DEV_ENTRIES_ENV } from "./dev-entries.ts";

/**
 * Publishes the entries `winui.config.ts` declares (`build.entries`) as
 * absolute source paths, through the environment, so every worker thread and
 * child process the dev run starts can find the source of the entry it spawns.
 *
 * @param root - The app's folder.
 * @param environment - Where to publish; this process's by default.
 */
export async function publishDevEntries({ root, environment = process.env }: {
  readonly root: string;
  readonly environment?: NodeJS.ProcessEnv;
}) {
  const { build } = await loadConfig(root);
  const entries = Object.fromEntries(
    Object.entries(build?.entries ?? {}).map(([name, file]) => [name, path.resolve(root, file)])
  );
  environment[DEV_ENTRIES_ENV] = JSON.stringify(entries);
}
