import { createWindowModuleRunner, LOG_EVENT, SWAPPED_EVENT } from "#src/vite/dev/runner.js";
import { startModuleServer } from "#src/vite/dev/server.js";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { InlineConfig } from "vite";
import { MessageChannel } from "node:worker_threads";
import { z } from "zod";

// A module runner over a folder of its own, to edit a module and await its swap.

const SWAP_DEADLINE_MILLISECONDS = 15_000;
const WATCH_SETTLE_MILLISECONDS = 500;
const parent = path.join(import.meta.dirname, "..", "..", ".verify");

const swappedSchema = z.object({
  files: z.array(z.string())
});

function normalized(file: string) {
  return path.resolve(file).replaceAll("\\", "/").toLowerCase();
}

/**
 * Whether a swap event reports `file`: a late event of an earlier edit must
 * not satisfy the wait of the next one.
 */
export function swapReports({ data, file }: {
  data: unknown;
  file: string;
}) {
  const parsed = swappedSchema.safeParse(data);
  return parsed.success && parsed.data.files.some(reported => normalized(reported) === normalized(file));
}

export function startSwapHarness(name: string) {
  return startSwapHarnessWith({ name });
}

/** `startSwapHarness` whose dev server also takes `config` (a test's own plugins). */
export async function startSwapHarnessWith({ name, config, isNative }: {
  name: string;
  config?: InlineConfig;
  /** Which files Node loads itself (`ModuleServerOptions.isNative`). */
  isNative?: (file: string) => boolean;
}) {
  mkdirSync(parent, { recursive: true });
  const root = realpathSync.native(mkdtempSync(path.join(parent, `${name}-`)));
  const channel = new MessageChannel();
  const server = await startModuleServer({
    root,
    port: channel.port1,
    ...config !== undefined && {
      config
    },
    ...isNative !== undefined && {
      isNative
    }
  });
  const modules = createWindowModuleRunner(channel.port2);
  const lines: string[] = [];
  channel.port1.on("message", (message: { event?: string; data?: unknown }) => {
    if (message.event === LOG_EVENT) {
      lines.push(String(message.data));
    }
  });
  return {
    /** The runner of now: a rebuilt module graph has a new one. */
    get runner() {
      return modules.runner;
    },
    /** Fetches every loaded module again and swaps those that differ, as a finished package build makes the server ask. */
    revalidate: () => modules.revalidate(),
    server,
    root,
    /** What the runner logged, one entry per line, as the dev server prints it. */
    lines,
    /** Waits for the runner to log a line matching `pattern`. */
    logged(pattern: RegExp) {
      return new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          clearInterval(poll);
          reject(new Error(`no log line matched ${pattern}`));
        }, SWAP_DEADLINE_MILLISECONDS);
        const poll = setInterval(() => {
          const line = lines.find(candidate => pattern.test(candidate));
          if (line !== undefined) {
            clearInterval(poll);
            clearTimeout(timer);
            resolve(line);
          }
        }, WATCH_SETTLE_MILLISECONDS / 10);
      });
    },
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
      const swapped = Promise.withResolvers<null>();
      const timer = setTimeout(() => swapped.reject(new Error("no swap arrived")), SWAP_DEADLINE_MILLISECONDS);
      let heard: object | undefined;
      // A rebuilt module graph has a new runner, which may be the one that takes this edit
      function hear() {
        const { runner } = modules;
        if (runner !== heard) {
          heard = runner;
          runner.hmrClient?.customListenersMap.set(SWAPPED_EVENT, [
            (data: unknown) => {
              if (swapReports({
                data,
                file
              })) {
                swapped.resolve(null);
              }
            }
          ]);
        }
      }

      hear();
      const follow = setInterval(hear, 1);
      writeFileSync(file, code);
      try {
        await swapped.promise;
      } finally {
        clearInterval(follow);
        clearTimeout(timer);
      }
    },
    async close() {
      await modules.runner.close();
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
