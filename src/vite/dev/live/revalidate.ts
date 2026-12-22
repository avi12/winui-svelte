import { createHash } from "node:crypto";
import type { FetchFunctionOptions, ModuleRunner } from "vite/module-runner";
import { z } from "zod";

/**
 * Finds the loaded modules that the server would now answer differently: after
 * it restarted (a changed config, env file or dependency) or after a file
 * Node loads itself changed.
 */
const timestamps = /[?&]t=\d+/gu;
const sourceMap = /\n\/\/# source(?:MappingURL|URL)=.*$/gmu;

/** How a window asks for a module again. */
export interface RevalidationOptions extends FetchFunctionOptions {
  /** The window has the module already, and keeps it if there is no answer. */
  readonly isRevalidation?: boolean;
}

const runnerSchema = z.object({
  transport: z.looseObject({
    invoke: z.custom<(name: string, data: unknown[]) => Promise<unknown>>()
  })
});

const fetchedSchema = z.object({
  code: z.string().optional(),
  externalize: z.string().optional()
});

/** A digest of a module's code without its timestamps and source map, so two copies compare without both being kept. */
function digestOf(code: string) {
  return createHash("sha1").update(code.replaceAll(timestamps, "").replaceAll(sourceMap, "")).digest("base64");
}

/** The urls of the modules to swap: each changed one, and the importers of a changed external. */
export async function staleModules(runner: ModuleRunner) {
  // The runner's transport is not in its public type.
  const { transport } = runnerSchema.parse(runner);
  const modules = runner.evaluatedModules.idToModuleMap;
  const stale = new Set<string>();
  const loaded = [...modules.values()].filter(node => node.meta !== undefined);
  await Promise.all(
          loaded.map(async node => {
    const meta = fetchedSchema.parse(node.meta);
    // Asked as its importer asked, since a bare package name resolves from there.
    const [importer] = node.importers;
    // A built-in or a virtual module that cannot be asked for again stays.
    const options: RevalidationOptions = {
      cached: false,
      isRevalidation: true
    };
    const answer = await transport.invoke("fetchModule", [node.url, importer, options]).catch(() => null);
    const now = fetchedSchema.safeParse(answer);
    if (!now.success) {
      return;
    }

    const isExternalChanged = meta.externalize !== now.data.externalize;
    if (isExternalChanged) {
      runner.evaluatedModules.invalidateModule(node);
      for (const importer of node.importers) {
        const url = modules.get(importer)?.url;
        if (url !== undefined) {
          stale.add(url);
        }
      }

      return;
    }

    const isCodeChanged = digestOf(meta.code ?? "") !== digestOf(now.data.code ?? "");
    if (isCodeChanged) {
      stale.add(node.url);
    }
  })
        );
  return [...stale];
}
