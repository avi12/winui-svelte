import { pathToFileURL } from "node:url";

const DEV_FLAG = "--dev";
// On the realm, not in the module: in dev a module graph rebuilt in place
// evaluates this file again, and `main` must not run a second time (a second
// `main` is a second instance of the app, which a single-instance app ends)
const STARTED_KEY = Symbol.for("winui-svelte.background-started");

interface StartedScope {
  readonly globalThis: unknown;
  [STARTED_KEY]?: boolean;
}

const scope: StartedScope = globalThis;
const IS_STARTED = scope[STARTED_KEY] === true;
if (!IS_STARTED) {
  scope[STARTED_KEY] = true;
  const [file, ...rest] = process.argv.slice(2);
  // Read by `__WINUI_DEV__` in the app's entrypoints; a build replaces it with false
  globalThis.__WINUI_DEV__ = rest.includes(DEV_FLAG);
  const entry = (await import(/* @vite-ignore */ pathToFileURL(file ?? "").href)).default;
  await entry.main({
    args: rest.filter(argument => argument !== DEV_FLAG),
    isDev: rest.includes(DEV_FLAG)
  });
}
