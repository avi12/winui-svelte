import { createWindowModuleRunner, SWAPPED_EVENT } from "#src/vite/dev/runner.js";
import { startModuleServer } from "#src/vite/dev/server.js";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { MessageChannel } from "node:worker_threads";

// A module runner over a folder of its own, to edit a module and await its swap.

const SWAP_DEADLINE_MILLISECONDS = 15_000;
const WATCH_SETTLE_MILLISECONDS = 500;
const parent = path.join(import.meta.dirname, "..", "..", ".verify");

export async function startSwapHarness(name: string) {
  mkdirSync(parent, { recursive: true });
  const root = realpathSync.native(mkdtempSync(path.join(parent, `${name}-`)));
  const channel = new MessageChannel();
  const server = await startModuleServer({
    root,
    port: channel.port1
  });
  const { runner } = createWindowModuleRunner(channel.port2);
  return {
    runner,
    write({ name: file, code }: {
      name: string;
      code: string;
    }) {
      const target = path.join(root, file);
      writeFileSync(target, code);
      return target;
    },
    /** Waits for the watcher to be ready for edits to what was imported. */
    settle: () => new Promise(resolve => setTimeout(resolve, WATCH_SETTLE_MILLISECONDS)),
    async edit({ file, code }: {
      file: string;
      code: string;
    }) {
      const swapped = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("no swap arrived")), SWAP_DEADLINE_MILLISECONDS);
        runner.hmrClient?.customListenersMap.set(SWAPPED_EVENT, [() => {
          clearTimeout(timer);
          resolve(null);
        }]);
      });
      writeFileSync(file, code);
      await swapped;
    },
    async close() {
      await runner.close();
      await server.close();
      channel.port1.close();
      channel.port2.close();
      rmSync(root, {
        recursive: true,
        force: true
      });
    }
  };
}
