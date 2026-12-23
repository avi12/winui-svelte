import { statSync } from "node:fs";
import type { Plugin } from "vite";

/**
 * Takes the writes the watcher says nothing of. It drops a change to a file
 * within 50 ms of the last one it told of, so a file saved and then written
 * again at once (an editor's formatter, an agent's second edit, a slow
 * machine that tells of the first write late) kept the first version until
 * some later save. Each file is looked at once more after that time, and a
 * file written since is told of here.
 */
const MISSED_WRITES_PLUGIN_NAME = "winui-svelte:missed-writes";
// Past the watcher's 50 ms, with room for a busy thread
const LOOK_AGAIN_MILLISECONDS = 100;

// When a file was last written, and its size; undefined once it is gone.
function stampOf(file: string) {
  const stats = statSync(file, { throwIfNoEntry: false });
  return stats === undefined ? undefined : `${stats.mtimeMs} ${stats.size}`;
}

/** Tells the server of a file written again too soon after a change for the watcher to say so. */
export function missedWritesPlugin() {
  const plugin: Plugin = {
    name: MISSED_WRITES_PLUGIN_NAME,
    configureServer({ watcher, environments }) {
      const looks = new Map<string, NodeJS.Timeout>();
      function lookAgain(file: string) {
        const taken = stampOf(file);
        clearTimeout(looks.get(file));
        const look = setTimeout(() => {
          looks.delete(file);
          const now = stampOf(file);
          const isWrittenSince = now !== undefined && now !== taken;
          if (isWrittenSince) {
            watcher.emit("change", file);
          }
        }, LOOK_AGAIN_MILLISECONDS);
        look.unref();
        looks.set(file, look);
      }

      // Told of as new only after it was loaded and written again: Vite takes a
      // new file for one it has no compiled copy of, and would serve that copy
      function forgetCompiled(file: string) {
        for (const { moduleGraph } of Object.values(environments)) {
          moduleGraph.onFileChange(file.replaceAll("\\", "/"));
        }
      }

      watcher.prependListener("change", lookAgain);
      watcher.prependListener("add", lookAgain);
      watcher.prependListener("add", forgetCompiled);
    }
  };
  return plugin;
}
