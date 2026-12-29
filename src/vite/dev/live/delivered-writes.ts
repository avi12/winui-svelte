import { stampOf } from "#src/dev/server/file-stamps.js";
import type { createStamps } from "#src/dev/server/file-stamps.js";
import type { Plugin } from "vite";

const DELIVERED_WRITES_PLUGIN_NAME = "winui-svelte:delivered-writes";

/**
 * A write counts as known to the server that replaces this one once the
 * update it caused was worked out and handed to the runners: the stamp of a
 * file is handed over only then, so a server replaced while it still works
 * out an update leaves the write to the next one, which tells of it again.
 *
 * @param stamps - The generation's stamps.
 * @returns The plugin; its last `hotUpdate` hook (one per environment) reports the write as delivered.
 */
export function deliveredWritesPlugin(stamps: Pick<ReturnType<typeof createStamps>, "delivered">) {
  // The environments still working out the update of a file, and what the file held when the first began
  const working = new Map<string, {
     count: number;
     stamp: string | undefined 
  }>();
  const plugin: Plugin = {
    name: DELIVERED_WRITES_PLUGIN_NAME,
    hotUpdate: {
      order: "pre",
      handler({ file }) {
        const entry = working.get(file) ?? {
          count: 0,
          stamp: stampOf(file)
        };
        entry.count += 1;
        working.set(file, entry);
      }
    }
  };
  const finish: Plugin = {
    name: `${DELIVERED_WRITES_PLUGIN_NAME}:finish`,
    hotUpdate: {
      order: "post",
      handler({ file }) {
        // The payload is sent right after the last hook returns
        setImmediate(() => {
          const entry = working.get(file);
          if (entry === undefined) {
            return;
          }

          entry.count -= 1;

          if (entry.count > 0) {
            return;
          }

          working.delete(file);
          stamps.delivered({
            file,
            stamp: entry.stamp
          });
        });
      }
    }
  };
  return [plugin, finish];
}
