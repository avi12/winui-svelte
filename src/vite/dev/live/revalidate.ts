import { errorOf } from "#src/vite/compile/diagnostics.js";
import { bareCode } from "./compiled-code.ts";
import { heldPackageOf, installedVersion } from "#src/vite/dev/swap/change/held-packages.js";
import { createHash } from "node:crypto";
import type { FetchFunctionOptions, ModuleRunner } from "vite/module-runner";
import { z } from "zod";

/**
 * Finds the loaded modules that the server would now answer differently: after
 * it restarted (a changed config, env file or dependency) or after a file
 * Node loads itself changed.
 */

const GONE_FILE_CODES = new Set<unknown>(["ENOENT", "ERR_LOAD_URL", "ERR_MODULE_NOT_FOUND"]);

/** Whether a failed fetch only says that the module's file is gone, which a window that asks again for everything it ever loaded expects. */
export function isGoneError(error: unknown) {
  return error instanceof Error && "code" in error && GONE_FILE_CODES.has(error.code);
}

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
  return createHash("sha1").update(bareCode(code)).digest("base64");
}

/** What the server answers differently for the modules a runner has loaded. */
export interface ModuleChanges {
  /** The urls of the modules to evaluate again: each changed one, and the importers of a changed external. */
  readonly urls: readonly string[];
  /** The ids of the changed modules that Node loads itself. */
  readonly externals: readonly string[];
  /** The code each module to evaluate again will run, by module id. */
  readonly codes: ReadonlyMap<string, string>;
  /** The packages that changed but never swap in a running thread (`held-packages.ts`), with the version installed now. */
  readonly held: ReadonlyMap<string, string | undefined>;
  /** The modules the server cannot compile now: while there is one, nothing of the rebuild swaps. */
  readonly uncompiled: readonly UncompiledModule[];
}

/** A loaded module that the server fails to answer for, and why. */
export interface UncompiledModule {
  readonly file: string;
  readonly error: Error;
}

/** The version of a held package that the modules importing it would load now. */
function versionNow({ name, runner }: {
  name: string;
  runner: ModuleRunner;
}) {
  const modules = runner.evaluatedModules.idToModuleMap;
  const importers = new Set<string>();
  for (const node of modules.values()) {
    if (heldPackageOf(node.file)?.name === name) {
      for (const id of node.importers) {
        importers.add(modules.get(id)?.file ?? id);
      }
    }
  }

  for (const file of importers) {
    const version = heldPackageOf(file) === undefined ? installedVersion({
      name,
      file
    }) : undefined;
    if (version !== undefined) {
      return version;
    }
  }

  return undefined;
}

/** Compares every loaded module with what the server answers now; it changes nothing in the runner. */
export async function staleModules(runner: ModuleRunner) {
  // The runner's transport is not in its public type.
  const { transport } = runnerSchema.parse(runner);
  const modules = runner.evaluatedModules.idToModuleMap;
  const stale = new Set<string>();
  const externals: string[] = [];
  const codes = new Map<string, string>();
  // The importers of a changed external, whose own code is what it was
  const dependents = new Map<string, string>();
  const heldNames = new Set<string>();
  const uncompiled: UncompiledModule[] = [];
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
    const answer = await transport.invoke("fetchModule", [node.url, importer, options]).catch((error: unknown) => {
      if (!isGoneError(error)) {
        uncompiled.push({
          file: node.file ?? node.url,
          error: errorOf(error)
        });
      }

      return null;
    });
    const now = fetchedSchema.safeParse(answer);
    if (!now.success) {
      return;
    }

    const isExternalChanged = meta.externalize !== now.data.externalize;
    const isCodeChanged = digestOf(meta.code ?? "") !== digestOf(now.data.code ?? "");
    const isChanged = isExternalChanged || isCodeChanged;
    if (!isChanged) {
      return;
    }

    const owner = heldPackageOf(node.file);
    if (owner !== undefined) {
      heldNames.add(owner.name);
      return;
    }

    if (isExternalChanged) {
      externals.push(node.id);
      for (const id of node.importers) {
        const dependent = modules.get(id);
        const canSwap = dependent !== undefined && heldPackageOf(dependent.file) === undefined;
        if (canSwap) {
          stale.add(dependent.url);
          dependents.set(id, fetchedSchema.parse(dependent.meta ?? {}).code ?? "");
        }
      }

      return;
    }

    codes.set(node.id, now.data.code ?? "");
    stale.add(node.url);
  })
        );
  return {
    urls: [...stale],
    externals,
    codes: new Map([...dependents, ...codes]),
    uncompiled,
    held: new Map([...heldNames].map(name => [name, versionNow({
      name,
      runner
    })]))
  } satisfies ModuleChanges;
}
