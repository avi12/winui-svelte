import type { createStamps } from "#src/dev/server/file-stamps.js";
import type { Plugin } from "vite";

const STAMP_LOADED_PLUGIN_NAME = "winui-svelte:stamp-loaded";
const QUERY_START = "?";
const VIRTUAL_PREFIX = "\0";

/**
 * Stamps each file as it is loaded, before it is read, so a write made while
 * the watcher is still blind has a stamp to be seen against, and not only the
 * one taken when the server is replaced.
 *
 * @param stamps - The generation's stamps.
 * @returns The plugin; it loads nothing itself.
 */
export function stampLoadedPlugin(stamps: ReturnType<typeof createStamps>) {
  const plugin: Plugin = {
    name: STAMP_LOADED_PLUGIN_NAME,
    enforce: "pre",
    load(id) {
      const isFile = !id.startsWith(VIRTUAL_PREFIX);
      if (isFile) {
        stamps.noteLoaded(id.split(QUERY_START)[0] ?? id);
      }

      return null;
    }
  };
  return plugin;
}
