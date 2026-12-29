import type { Part } from "./define-part.ts";

const modules = new WeakMap<Part, string>();
const STACK_FILE = /(file:\/\/\/[^\s()]+?|[A-Za-z]:[\\/][^\s()]+?)(?::\d+){2}\)?\s*$/u;
const OWN_FILE = /\/node_modules\/winui-svelte\/|\/entrypoints\/parts\/(?:define-part|part-module)\.[cm]?[jt]s$|\/vite\/hot-swap\/runtime\.[cm]?[jt]s$/u;

/**
 * The same file, written the same way: a `file:` URL or a path, forward
 * slashes, no query, lowercase (Windows paths do not differ by case).
 *
 * @param location - A module's path or URL.
 * @returns The comparable path.
 */
export function comparableModule(location: string) {
  const [withoutQuery = ""] = location.split("?");
  const path = withoutQuery.startsWith("file:///") ? decodeURIComponent(withoutQuery.slice("file:///".length)) : withoutQuery;
  return path.replaceAll("\\", "/").toLowerCase();
}

/**
 * Notes the module that declared a part, read from the call stack of
 * `definePart`, so that a save of that module restarts the part even when
 * the text of `start` is the same.
 *
 * @param part - The part just defined.
 */
export function rememberPartModule(part: Part) {
  const frames = (new Error().stack ?? "").split("\n");
  const found = frames.map(frame => STACK_FILE.exec(frame)?.[1]).find(file => file !== undefined && !OWN_FILE.test(comparableModule(file)));
  if (found !== undefined) {
    modules.set(part, comparableModule(found));
  }
}

/**
 * The module that declared a part.
 *
 * @param part - The part.
 * @returns The comparable path, or undefined when the stack did not name one.
 */
export function partModule(part: Part) {
  return modules.get(part);
}
