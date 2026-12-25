import { collectThread } from "./collect.ts";
import type { ExternalUse, ModuleSource } from "./collect.ts";
import { bundleExternals } from "./externals.ts";
import { manifestFile, versioned } from "./manifest.ts";
import type { DevThreadsConfig } from "#src/config/define-config.js";
import { moduleServerConfig, threadFiles } from "#src/dev/workers/publish-config.js";
import { startModuleServer } from "#src/vite/dev/server.js";
import { SwappableEvaluator } from "#src/vite/hot-swap/swapping-runner.js";
import { RUNNER_BUILD_ENVIRONMENT } from "#src/vite/plugins/component-state/runner-build.js";
import { WINDOW_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Writes the runner format of an app's threads (`build.threadFormat:
 * "runner"`): a dev module server, started as `winui dev` starts it, answers
 * every module each thread imports, and the answers are written beside the
 * bundle, so a dev run that starts later finds the same modules and swaps
 * only those whose source changed since.
 */

function serializedBuiltins(builtins: readonly (string | RegExp)[]) {
  return builtins.map(builtin => typeof builtin === "string" ? {
    type: "string" as const,
    value: builtin
  } : {
    type: "RegExp" as const,
    source: builtin.source,
    flags: builtin.flags
  });
}

const NODE_ENVIRONMENT = "NODE_ENV";
const DEVELOPMENT = "development";
const RUNNER_BUILD = "1";

// Vite reads the mode from NODE_ENV, which the app's build left at production:
// the module server would compile Svelte without its dev checks, and a dev run
// that takes the thread over (NODE_ENV development) would find every component
// changed and evaluate it again
async function startDevelopmentServer(root: string) {
  const previous = process.env[NODE_ENVIRONMENT];
  process.env[NODE_ENVIRONMENT] = DEVELOPMENT;
  process.env[RUNNER_BUILD_ENVIRONMENT] = RUNNER_BUILD;
  try {
    return await startModuleServer({
      root,
      ...await moduleServerConfig({ root })
    });
  } finally {
    delete process.env[RUNNER_BUILD_ENVIRONMENT];

    if (previous === undefined) {
      delete process.env[NODE_ENVIRONMENT];
    } else {
      process.env[NODE_ENVIRONMENT] = previous;
    }
  }
}

async function collectAll({ root, entries }: { readonly root: string; readonly entries: (readonly [string, string])[] }) {
  // Served as every dev run serves the app, so a later run finds the same modules
  const server = await startDevelopmentServer(root);
  try {
    const environment = server.environments[WINDOW_ENVIRONMENT];
    if (environment === undefined) {
      throw new Error(`the dev server has no ${WINDOW_ENVIRONMENT} environment`);
    }

    // The source maps line up with the runner's own evaluator
    const { startOffset } = new SwappableEvaluator();
    const source: ModuleSource = {
      fetchModule: (specifier, importer) => environment.fetchModule(specifier, importer, {
        cached: false,
        startOffset
      }),
      builtins: serializedBuiltins(environment.config.resolve.builtins)
    };
    return await Promise.all(
                   entries.map(async ([thread, entry]) => ({
      thread,
      ...await collectThread({
        source,
        entry
      })
    }))
                 );
  } finally {
    await server.close();
  }
}

function mergedUses(threads: { readonly externals: Map<string, ExternalUse> }[]) {
  const merged = new Map<string, ExternalUse>();
  for (const { externals } of threads) {
    for (const [url, use] of externals) {
      const known = merged.get(url);
      if (known === undefined) {
        merged.set(url, {
          ...use,
          specifiers: new Set(use.specifiers),
          names: new Set(use.names)
        });
        continue;
      }

      for (const specifier of use.specifiers) {
        known.specifiers.add(specifier);
      }

      for (const name of use.names) {
        known.names.add(name);
      }

      known.isNamespace ||= use.isNamespace;
    }
  }

  return merged;
}

/**
 * Builds the runner format of the threads `loadThreadModule` loads.
 *
 * @returns The files written, relative to `outDirectory`.
 */
export async function buildRunnerThreads({ root, outDirectory, threads }: {
  readonly root: string;
  readonly outDirectory: string;
  /** The declared threads (`dev.threads`); the `main` and `window` entrypoints by default. */
  readonly threads?: DevThreadsConfig | undefined;
}) {
  // The runner asks for the entry as `loadThreadModule` names it
  const entries = Object.entries(
                    threadFiles({
    root,
    threads
  })
                  ).map(([thread, file]) => [thread, file.replaceAll("\\", "/")] as const);
  if (entries.length === 0) {
    return [];
  }

  const collected = await collectAll({
    root,
    entries
  });
  const externals = await bundleExternals({
    root,
    outDirectory,
    uses: mergedUses(collected)
  });
  return collected.map(({ thread, manifest, externals: uses }) => {
    const file = manifestFile({
      outDirectory,
      thread
    });
    mkdirSync(path.dirname(file), { recursive: true });
    const own = Object.fromEntries(
                  [...uses.keys()].flatMap(url => {
      const copy = externals[url];
      return copy === undefined ? [] : [[url, copy]];
    })
                );
    writeFileSync(
      file, JSON.stringify(
                          versioned({
      ...manifest,
      externals: own
    })
                        )
    );
    return path.relative(outDirectory, file);
  });
}
