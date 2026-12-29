import type { Plugin } from "vite";

/**
 * A new server generation has transformed only part of the app when a file is
 * written: Vite then finds a module it has not analyzed yet (it does not know
 * whether it accepts an update), stops there and reports no update, so the
 * runner that evaluated the file never hears of the write. The module is
 * transformed before the update is worked out.
 */
const ANALYZED_WRITES_PLUGIN_NAME = "winui-svelte:analyzed-writes";

/** Transforms each module a write touches that the server has not analyzed, so that its update reaches the runners. */
export function analyzedWritesPlugin() {
  const plugin: Plugin = {
    name: ANALYZED_WRITES_PLUGIN_NAME,
    enforce: "pre",
    async hotUpdate({ modules }) {
      const unanalyzed = modules.filter(node => node.isSelfAccepting === undefined && node.id !== null);
      await Promise.all(unanalyzed.map(node => this.environment.transformRequest(node.url).catch(() => null)));
    }
  };
  return plugin;
}
