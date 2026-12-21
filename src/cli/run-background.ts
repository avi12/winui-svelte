import { pathToFileURL } from "node:url";

const DEV_FLAG = "--dev";
const [file, ...rest] = process.argv.slice(2);
// Read by `__WINUI_DEV__` in the app's entrypoints; a build replaces it with false
globalThis.__WINUI_DEV__ = rest.includes(DEV_FLAG);
const entry = (await import(/* @vite-ignore */ pathToFileURL(file ?? "").href)).default;
await entry.main({
  args: rest.filter(argument => argument !== DEV_FLAG),
  isDev: rest.includes(DEV_FLAG)
});
