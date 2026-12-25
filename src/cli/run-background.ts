import { hasEntryStarted, markEntryStarted } from "#src/dev/workers/entry-started.js";
import { pathToFileURL } from "node:url";

const DEV_FLAG = "--dev";
const [file, ...rest] = process.argv.slice(2);
// Only the first word is the dev run's flag: the others are the app's own, whatever they look like
const IS_DEV = rest[0] === DEV_FLAG;
// Read by `__WINUI_DEV__` in the app's entrypoints; a build replaces it with false
globalThis.__WINUI_DEV__ = IS_DEV;
// Every time, its main only once: a module graph rebuilt in place holds the
// app's modules through this import, and a module it lacks no longer swaps
const entry = (await import(/* @vite-ignore */ pathToFileURL(file ?? "").href)).default;
// Asked here, never through a `const`: the hot swap keeps a const a call made,
// so this module evaluated again after a package rebuild would read the old
// `false` and run the app's `main` a second time
if (!hasEntryStarted()) {
  // Only once the entry has loaded: one that failed to load (a missing file)
  // is evaluated again at the next save, and its main must run then
  markEntryStarted();
  await entry.main({
    args: IS_DEV ? rest.slice(1) : rest,
    isDev: IS_DEV
  });
}
