import { takeClosureReports } from "./closures/report.ts";
import type { ClosureSwapReport } from "./closures/report.ts";
import { removedExports, stillBound } from "./removed-exports.ts";
import { COMMON_JS_EXPORTS } from "#src/vite/dev/live/module-type.js";
import { forgetCommonJs } from "#src/vite/dev/live/node.js";
import path from "node:path";
import type { ModuleRunnerContext } from "vite/module-runner";
import {
  ESModulesEvaluator,
  EvaluatedModules,
  ModuleRunner,
  ssrDynamicImportKey,
  ssrExportAllKey,
  ssrExportNameKey,
  ssrImportKey,
  ssrImportMetaKey,
  ssrModuleExportsKey
} from "vite/module-runner";

/**
 * The module runner's half of the hot swap. When a module evaluates again
 * (a hot update, or a change no module accepted, which `runner.ts` re-imports
 * in place), its importers still hold the exports object of the evaluation
 * they imported: each older exports object is re-pointed to the new
 * evaluation's bindings, so an importer reads the module's newest values.
 * A Svelte component is left out: its HMR keeps its own identity.
 */
type ModuleNode = Parameters<EvaluatedModules["invalidateModule"]>[0];

/** What the runner is told of each re-evaluation, applied or not. */
export interface SwapListener {
  onSwapped: (file: string) => void;
  /** What the swap did to the closures its module had already made, when the module has closures. */
  onClosures?: (report: ClosureSwapReport) => void;
  onFailed: (failure: {
    file: string;
    error: unknown;
  }) => void;
}

const COMPONENT_EXTENSION = ".svelte";
// The stack frame of the module's own code: `file:line:column`.
const framePosition = /:(\d+):(\d+)\)?$/u;

type ModuleBody = (...context: unknown[]) => Promise<void>;
type ModuleBodyConstructor = new (...source: string[]) => ModuleBody;

// The constructor of async functions is not a global; Vite's evaluator reads
// it the same way.
const AsyncFunction: ModuleBodyConstructor = Object.getPrototypeOf(async () => {
  // Only its constructor is read.
}).constructor;
const CONTEXT_KEYS = [
  ssrModuleExportsKey,
  ssrImportMetaKey,
  ssrImportKey,
  ssrDynamicImportKey,
  ssrExportAllKey,
  ssrExportNameKey
] as const;

function isExportsObject(value: unknown): value is object {
  return typeof value === "function" || typeof value === "object" && value !== null;
}

/**
 * A CommonJS module's namespace with every name of its exports object: Node
 * lists only the names it finds by reading the source, and a runner-format
 * build's copy (`runner-format/externals.ts`) none, so a name imported, or
 * read from a dynamic `import()`'s namespace, would be missing. A name reads
 * the exports object at each access, as a CommonJS importer would.
 */
function withCommonJsNames(namespace: unknown) {
  if (!isExportsObject(namespace)) {
    return namespace;
  }

  const exports: unknown = Reflect.get(namespace, COMMON_JS_EXPORTS);
  if (!isExportsObject(exports)) {
    return namespace;
  }

  const missing = Object.keys(exports).filter(name => !(name in namespace));
  if (missing.length === 0) {
    return namespace;
  }

  const complete: Record<string, unknown> = { ...namespace };
  for (const name of missing) {
    Object.defineProperty(complete, name, {
      enumerable: true,
      get: () => Reflect.get(exports, name)
    });
  }

  return complete;
}

/**
 * Vite's own evaluator, without the `Object.seal` it ends with: a sealed
 * exports object could not be re-pointed when the module swaps. An external
 * module loads from where `mapExternal` says (a runner-format build ships its
 * own copy), while the runner still knows it by the URL the server gave.
 */
export class SwappableEvaluator extends ESModulesEvaluator {
  private readonly mapExternal: (url: string) => string;

  constructor(mapExternal: (url: string) => string = url => url) {
    super();
    this.mapExternal = mapExternal;
  }

  override async runExternalModule(filepath: string) {
    const mapped = this.mapExternal(filepath);
    forgetCommonJs(mapped);
    const namespace: unknown = await super.runExternalModule(mapped);
    return withCommonJsNames(namespace);
  }

  override async runInlinedModule(context: ModuleRunnerContext, code: string) {
    const body = new AsyncFunction(...CONTEXT_KEYS, `"use strict";\n${code}`);
    await body(...CONTEXT_KEYS.map(key => context[key]));
  }
}

// What a module had before it was invalidated, to give it back when the
// evaluation that replaces it fails.
interface Evaluation {
  readonly evaluated: boolean;
  readonly meta: ModuleNode["meta"];
  readonly map: ModuleNode["map"];
  readonly promise: ModuleNode["promise"];
  readonly exports: object;
  readonly imports: readonly string[];
}

class SwappingModules extends EvaluatedModules {
  // Every exports object a module had, by module id: importers of each
  // evaluation hold their own.
  readonly history = new Map<string, object[]>();

  // The evaluation each module had when it was last invalidated, by module id.
  private readonly previous = new Map<string, Evaluation>();

  override invalidateModule(node: ModuleNode) {
    const exports: unknown = node.exports;
    const hasExports = typeof exports === "object" && exports !== null;
    if (hasExports) {
      const previous = this.history.get(node.id) ?? [];
      previous.push(exports);
      this.history.set(node.id, previous);
      this.previous.set(node.id, {
        evaluated: node.evaluated,
        meta: node.meta,
        map: node.map,
        promise: node.promise,
        exports,
        imports: [...node.imports]
      });
    }

    super.invalidateModule(node);
  }

  /** The module's new evaluation is live: what it had before is no longer needed. */
  commit(id: string) {
    this.previous.delete(id);
  }

  /**
   * Gives a module back the evaluation it had before it was invalidated, after
   * the one that was to replace it failed: its importers and later imports get
   * its exports again, never the failure (a rejected evaluation the runner
   * would otherwise hand every later importer). A module with nothing kept is
   * left as it is.
   */
  restore(node: ModuleNode) {
    const evaluation = this.previous.get(node.id);
    if (evaluation === undefined) {
      return;
    }

    this.previous.delete(node.id);
    this.history.get(node.id)?.pop();
    const { imports, ...state } = evaluation;
    Object.assign(node, state);
    for (const id of imports) {
      node.imports.add(id);
    }
  }
}

function repoint({ stale, current }: {
  stale: object;
  current: object;
}) {
  for (const key of Reflect.ownKeys(stale)) {
    const isGone = key !== Symbol.toStringTag && !Reflect.has(current, key);
    if (isGone) {
      Reflect.deleteProperty(stale, key);
    }
  }

  for (const key of Reflect.ownKeys(current)) {
    const descriptor = Reflect.getOwnPropertyDescriptor(current, key);
    const isExport = key !== Symbol.toStringTag && descriptor !== undefined;
    if (isExport) {
      Reflect.defineProperty(stale, key, descriptor);
    }
  }
}

/** A swap refused because the new code dropped an export its importers still read. */
class RemovedExportError extends Error {
  override readonly name = "RemovedExportError";
}

/** Where in `file` an error was thrown, as `file:line:column`, from its stack. */
export function locationOf({ file, error }: {
  file: string;
  error: unknown;
}) {
  const stack = error instanceof Error ? error.stack ?? "" : "";
  const name = path.basename(file);
  const frame = stack.split("\n").find(line => line.includes(name) && framePosition.test(line));
  const position = frame === undefined ? null : framePosition.exec(frame);
  if (position === null) {
    return file;
  }

  return `${path.normalize(file)}:${position[1]}:${position[2]}`;
}

/** A module runner whose modules swap in place (see the top of this file). */
export class SwappingModuleRunner extends ModuleRunner {
  private readonly listener: SwapListener;
  private readonly swappingModules: SwappingModules;

  constructor({ options, evaluator, listener }: {
    options: Omit<ConstructorParameters<typeof ModuleRunner>[0], "evaluatedModules">;
    evaluator: ConstructorParameters<typeof ModuleRunner>[1];
    listener: SwapListener;
  }) {
    const evaluatedModules = new SwappingModules();
    super({
      ...options,
      evaluatedModules
    }, evaluator);
    this.listener = listener;
    this.swappingModules = evaluatedModules;
  }

  /**
   * Takes over the modules `previous` evaluated, as a swap of each: every
   * exports object its importers hold is re-pointed to this runner's
   * evaluation of the module once it has evaluated here (`recovery.ts`).
   */
  inherit(previous: SwappingModuleRunner) {
    for (const node of previous.swappingModules.idToModuleMap.values()) {
      const exports: unknown = node.exports;
      const older = previous.swappingModules.history.get(node.id) ?? [];
      const held = typeof exports === "object" && exports !== null ? [...older, exports] : [...older];
      if (held.length > 0) {
        this.swappingModules.history.set(node.id, held);
      }
    }
  }

  /**
   * Evaluates a loaded module again. When that fails (a fetch, or code that
   * throws), the module keeps the evaluation it had: its importers hold its
   * exports as before, and a later import gets them too, rather than an
   * evaluation half made.
   *
   * @param url - The module's url, as the runner knows it.
   * @returns What it failed with, or `undefined`.
   */
  async evaluateAgain(url: string) {
    const node = this.swappingModules.getModuleByUrl(url);
    if (node === undefined) {
      return undefined;
    }

    this.swappingModules.invalidateModule(node);
    try {
      await this.import(url);
      return undefined;
    } catch (error) {
      this.swappingModules.restore(node);
      return error;
    }
  }

  /**
   * Evaluates loaded modules again as one change: none keeps what it had while
   * another evaluates, so each reads the new code of the others. One that fails
   * keeps the evaluation it had, as with `evaluateAgain`.
   *
   * @param urls - The modules' urls, as the runner knows them.
   * @returns What each failed one failed with, by url.
   */
  async evaluateTogether(urls: readonly string[]) {
    const nodes = urls.flatMap(url => this.swappingModules.getModuleByUrl(url) ?? []);
    for (const node of nodes) {
      const dispose = this.hmrClient?.disposeMap.get(node.url);
      await dispose?.(this.hmrClient?.dataMap.get(node.url));
    }

    for (const node of nodes) {
      this.swappingModules.invalidateModule(node);
    }

    const failures = new Map<string, unknown>();
    for (const node of nodes) {
      try {
        await this.import(node.url);
      } catch (error) {
        this.swappingModules.restore(node);
        failures.set(node.url, error);
      }
    }

    return failures;
  }

  // The exports the new code dropped or renamed that an importer still reads:
  // what it made before the swap would read them as undefined, so such a swap
  // is refused and the module keeps the code it had (a save that is read before
  // it is written out looks the same: every export gone).
  private stillReadRemovedExports({ mod, stale, current }: {
    mod: ModuleNode;
    stale: readonly object[];
    current: object;
  }) {
    const names = new Set(stale.flatMap(older => removedExports({
      stale: older,
      current
    })));
    if (names.size === 0) {
      return [];
    }

    return [...mod.importers].flatMap(importerId => {
      const meta = this.swappingModules.getModuleById(importerId)?.meta;
      const code = meta !== undefined && "code" in meta ? meta.code : undefined;
      const bound = code === undefined ? [] : stillBound({
        code,
        source: mod.url,
        names: [...names]
      });
      return bound.map(name => `${name}, which ${importerId} still reads`);
    });
  }

  protected override async directRequest(url: string, mod: ModuleNode, callstack: string[]) {
    const previous = this.swappingModules.history.get(mod.id) ?? [];
    const isSwap = previous.length > 0 && mod.meta !== undefined && !("externalize" in mod.meta);
    if (!isSwap) {
      return super.directRequest(url, mod, callstack);
    }

    const file = path.normalize(mod.file);
    let exports: unknown;
    try {
      exports = await super.directRequest(url, mod, callstack);
    } catch (error) {
      // Said first, while the source map is still the failed code's.
      this.listener.onFailed({
        file,
        error
      });
      this.swappingModules.restore(mod);
      throw error;
    }

    const isComponent = mod.file.endsWith(COMPONENT_EXTENSION);
    // A Svelte component is left out: its HMR keeps its own identity
    const plain = typeof exports === "object" && exports !== null && !isComponent ? exports : null;
    const stillRead = plain === null ? [] : this.stillReadRemovedExports({
      mod,
      stale: previous,
      current: plain
    });
    if (stillRead.length > 0) {
      const error = new RemovedExportError(`the new code no longer exports ${stillRead.join("; ")}: the module keeps the code it had`);
      this.listener.onFailed({
        file,
        error
      });
      this.swappingModules.restore(mod);
      throw error;
    }

    this.swappingModules.commit(mod.id);

    if (plain !== null) {
      for (const stale of previous) {
        repoint({
          stale,
          current: plain
        });
      }
    }

    const { onClosures } = this.listener;
    if (onClosures !== undefined) {
      for (const report of takeClosureReports(file)) {
        onClosures(report);
      }
    }

    this.listener.onSwapped(file);
    return exports;
  }
}
