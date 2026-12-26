import { takeClosureReports } from "./closures/report.ts";
import type { ClosureSwapReport } from "./closures/report.ts";
import { loadExternals, repointExternals, swappableNamespace } from "./external-modules.ts";
import type { ExternalAnswer, IncomingExternal } from "./external-modules.ts";
import { RemovedExportError, stillReadRemovedExports } from "./removed-exports.ts";
import { followCommonJsNames, withCommonJsNames } from "./common-js-names.ts";
import { isModuleExports, repoint, SwappingModules } from "./swapping-modules.ts";
import type { ModuleNode } from "./swapping-modules.ts";
import { disposeModules, undoChange } from "./undo-change.ts";
import { forgetCommonJs } from "#src/vite/dev/live/node.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ModuleEvaluator, ModuleRunnerContext } from "vite/module-runner";
import {
  ESModulesEvaluator,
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
/** What the server answers differently for the modules a runner has loaded (`live/revalidate.ts`). */
interface IncomingChanges {
  /** The new code of each changed module, by module id. */
  readonly codes: ReadonlyMap<string, string>;
  /** What the server answers for each changed module that Node loads itself, by the id it was loaded by. */
  readonly externals: ReadonlyMap<string, ExternalAnswer>;
}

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
    return followCommonJsNames({
      namespace: swappableNamespace({
        namespace: withCommonJsNames(namespace),
        url: mapped
      }),
      source: namespace
    });
  }

  override async runInlinedModule(context: ModuleRunnerContext, code: string) {
    const body = new AsyncFunction(...CONTEXT_KEYS, `"use strict";\n${code}`);
    await body(...CONTEXT_KEYS.map(key => context[key]));
  }
}

// A Svelte component is left out: its HMR keeps its own identity
function repointableExports({ mod, exports }: {
  mod: ModuleNode;
  exports: unknown;
}) {
  if (mod.file.endsWith(COMPONENT_EXTENSION)) {
    return null;
  }

  return isModuleExports(exports) ? exports : null;
}

/** A module runner whose modules swap in place (see the top of this file). */
export class SwappingModuleRunner extends ModuleRunner {
  private readonly listener: SwapListener;
  private readonly swappingModules: SwappingModules;
  private readonly externalEvaluator: ModuleEvaluator;

  // The new code of each module of the change being applied, by module id
  private incoming: ReadonlyMap<string, string> | null = null;

  // The modules evaluating as one (`evaluateAllOrNone`), which one failure ends
  private swapSet: {
    readonly ids: ReadonlySet<string>;
    isFailed: boolean;
  } | null = null;
  private isUndoing = false;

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
    this.externalEvaluator = evaluator ?? new SwappableEvaluator();
    this.listener = listener;
    this.swappingModules = evaluatedModules;
  }

  /**
   * Takes over the modules `previous` evaluated, as a swap of each: every
   * exports object its importers hold is re-pointed to this runner's
   * evaluation of the module once it has evaluated here (`recovery.ts`).
   */
  inherit(previous: SwappingModuleRunner) {
    this.swappingModules.inheritHeld(previous.swappingModules);
    for (const node of previous.swappingModules.idToModuleMap.values()) {
      const exports: unknown = node.exports;
      const older = previous.swappingModules.history.get(node.id) ?? [];
      const held = isModuleExports(exports) ? [...older, exports] : [...older];
      if (held.length > 0) {
        this.swappingModules.history.set(node.id, held);
      }
    }
  }

  /** Whether a loaded module belongs to a package that never swaps in a running thread (`held-packages.ts`). */
  isHeld(node: ModuleNode) {
    return this.swappingModules.isHeld(node);
  }

  /** Looks again at which loaded modules are held (`holdNamed`). */
  holdLoaded() {
    this.swappingModules.holdLoaded();
  }

  /** The versions of those packages this thread runs, by name, where its manifest could be read. */
  get heldVersions() {
    return this.swappingModules.heldVersions;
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
   * Evaluates loaded modules again as one change: each reads the new code of
   * the others, and either all of them take their new code or all go on with
   * the code they had. The change stays open afterwards, for what else belongs
   * to it (the updates of components): `undo` takes back every module of
   * `changes` that has run new code since, and `commit` ends it.
   *
   * @param options - The urls to evaluate, and what the server answers differently.
   */
  async evaluateAllOrNone({ urls, changes }: {
    urls: readonly string[];
    changes: IncomingChanges;
  }) {
    const modules = this.swappingModules;
    const nodes = urls.flatMap(url => modules.getModuleByUrl(url) ?? []);
    const snapshot = this.swappingModules.snapshot([...nodes.map(node => node.id), ...changes.codes.keys()]);
    const disposers = new Map(this.hmrClient?.disposeMap);
    const ids = new Set(nodes.map(node => node.id));
    let giveBackExternals: (() => void) | undefined;
    const undo = async (accepted: readonly string[]) => {
      giveBackExternals?.();
      this.incoming = null;
      this.isUndoing = true;
      try {
        await undoChange({
          runner: this,
          modules,
          snapshot,
          disposers,
          always: ids,
          accepted
        });
      } finally {
        this.isUndoing = false;
      }
    };
    this.incoming = changes.codes;
    this.swapSet = {
      ids,
      isFailed: false
    };
    let failure: unknown;
    try {
      // Their importers read the new version through what they hold, and never run again for it
      const incoming = await loadExternals({
        answers: changes.externals,
        modules,
        evaluator: this.externalEvaluator
      });
      this.checkExternals(incoming);
      giveBackExternals = repointExternals(incoming);
      await disposeModules({
        runner: this,
        nodes
      });
      for (const node of nodes) {
        modules.invalidateModule(node);
      }

      for (const node of nodes) {
        await this.import(node.url);
      }

      for (const { answer } of incoming) {
        this.listener.onSwapped(fileURLToPath(answer.externalize));
      }
    } catch (error) {
      failure = error ?? new Error("a module threw nothing");
    } finally {
      this.swapSet = null;
    }

    if (failure !== undefined) {
      await undo([]);
    }

    return {
      /** What the first module that failed threw; the change is undone then. */
      failure,
      undo,
      commit: () => {
        this.incoming = null;
      }
    };
  }

  private checkExternals(incoming: readonly IncomingExternal[]) {
    for (const { node, answer, held, current } of incoming) {
      const stillRead = this.stillReadRemovedExports({
        mod: node,
        stale: [held],
        current
      });
      if (stillRead.length > 0) {
        const error = new RemovedExportError(`the new version of ${node.url} no longer exports ${stillRead.join("; ")}`);
        this.listener.onFailed({
          file: fileURLToPath(answer.externalize),
          error
        });
        throw error;
      }
    }
  }

  private stillReadRemovedExports(options: Omit<Parameters<typeof stillReadRemovedExports>[0], "codeOf">) {
    return stillReadRemovedExports({
      ...options,
      codeOf: importerId => {
        const meta = this.swappingModules.getModuleById(importerId)?.meta;
        // An importer that changes in the same swap is judged by its new code
        return this.incoming?.get(importerId) ?? (meta !== undefined && "code" in meta ? meta.code : undefined);
      }
    });
  }

  protected override async directRequest(url: string, mod: ModuleNode, callstack: string[]) {
    const exports: unknown = await this.requestSwapping({
      url,
      mod,
      callstack
    });
    this.swappingModules.holdEvaluated(mod);
    return exports;
  }

  // Said once for a set, by the module that failed first: those importing it fail with it.
  private failSwap({ mod, error }: {
    mod: ModuleNode;
    error: unknown;
  }) {
    const set = this.swapSet?.ids.has(mod.id) === true ? this.swapSet : null;
    const isSaid = this.isUndoing || set?.isFailed === true;
    if (!isSaid) {
      this.listener.onFailed({
        file: path.normalize(mod.file),
        error
      });
    }

    if (set === null) {
      this.swappingModules.restore(mod);
      return;
    }

    set.isFailed = true;
  }

  private async requestSwapping({ url, mod, callstack }: {
    url: string;
    mod: ModuleNode;
    callstack: string[];
  }) {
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
      this.failSwap({
        mod,
        error
      });
      throw error;
    }

    const plain = repointableExports({
      mod,
      exports
    });
    const isUnchecked = plain === null || this.isUndoing;
    const stillRead = isUnchecked ? [] : this.stillReadRemovedExports({
      mod,
      stale: previous,
      current: plain
    });
    if (stillRead.length > 0) {
      const error = new RemovedExportError(`the new code no longer exports ${stillRead.join("; ")}: the module keeps the code it had`);
      this.failSwap({
        mod,
        error
      });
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

    const closures = takeClosureReports(file);
    if (this.isUndoing) {
      return exports;
    }

    for (const report of closures) {
      this.listener.onClosures?.(report);
    }

    this.listener.onSwapped(file);
    return exports;
  }
}
