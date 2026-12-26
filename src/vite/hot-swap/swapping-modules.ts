import { heldPackageOf, namedVersion, versionIn } from "#src/vite/dev/swap/change/held-packages.js";
import { EvaluatedModules } from "vite/module-runner";

/** A module as the runner knows it. */
export type ModuleNode = Parameters<EvaluatedModules["invalidateModule"]>[0];

/** What a module exports, by name. */
export type ModuleExports = Record<string, unknown>;

/** Whether a value is a module's exports object. */
export function isModuleExports(value: unknown): value is ModuleExports {
  return typeof value === "object" && value !== null;
}

// What a module had before it was invalidated, to give it back when the
// evaluation that replaces it fails.
interface Evaluation {
  readonly evaluated: boolean;
  readonly meta: ModuleNode["meta"];
  readonly map: ModuleNode["map"];
  readonly promise: ModuleNode["promise"];
  readonly exports: ModuleExports;
  readonly imports: readonly string[];
}

/** What some modules ran, and which module each url named, before a change of them. */
export interface GraphSnapshot {
  readonly evaluations: ReadonlyMap<string, Evaluation>;
  readonly urls: ReadonlyMap<string, ModuleNode>;
}

function evaluationOf(node: ModuleNode) {
  const exports: unknown = node.exports;
  if (!isModuleExports(exports)) {
    return undefined;
  }

  return {
    evaluated: node.evaluated,
    meta: node.meta,
    map: node.map,
    promise: node.promise,
    exports,
    imports: [...node.imports]
  } satisfies Evaluation;
}

function assignEvaluation({ node, evaluation }: {
  node: ModuleNode;
  evaluation: Evaluation;
}) {
  const { imports, ...state } = evaluation;
  Object.assign(node, state);
  for (const id of imports) {
    node.imports.add(id);
  }
}

/** The runner's modules, with what each had before it was last invalidated, and those a running thread never swaps. */
export class SwappingModules extends EvaluatedModules {
  // Every exports object a module had, by module id: importers of each
  // evaluation hold their own.
  readonly history = new Map<string, ModuleExports[]>();

  /** The version of each held package (`held-packages.ts`) that this thread runs, by name. */
  readonly heldVersions = new Map<string, string>();

  // The evaluation each module had when it was last invalidated, by module id.
  private readonly previous = new Map<string, Evaluation>();
  private readonly held = new Set<string>();

  override invalidateModule(node: ModuleNode) {
    if (this.isHeld(node)) {
      return;
    }

    const evaluation = evaluationOf(node);
    if (evaluation !== undefined) {
      const previous = this.history.get(node.id) ?? [];
      previous.push(evaluation.exports);
      this.history.set(node.id, previous);
      this.previous.set(node.id, evaluation);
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
    assignEvaluation({
      node,
      evaluation
    });
  }

  /** Whether the module evaluated and belongs to a package that never swaps in a running thread. */
  isHeld(node: ModuleNode) {
    return this.held.has(node.id);
  }

  /** Notes a module that evaluated: from then on one of a held package is never invalidated. */
  holdEvaluated(node: ModuleNode) {
    const owner = heldPackageOf(node.file);
    if (owner === undefined) {
      return;
    }

    this.held.add(node.id);

    if (!this.heldVersions.has(owner.name)) {
      const version = namedVersion(owner.name) ?? versionIn(owner.folder);
      if (version !== undefined) {
        this.heldVersions.set(owner.name, version);
      }
    }
  }

  /** Looks again at which of the loaded modules are held, once the packages held were named anew (`holdNamed`). */
  holdLoaded() {
    for (const node of this.idToModuleMap.values()) {
      this.held.delete(node.id);

      if (evaluationOf(node) !== undefined) {
        this.holdEvaluated(node);
      }
    }
  }

  /** Takes over what `previous` holds of the packages that never swap. */
  inheritHeld(previous: SwappingModules) {
    for (const id of previous.held) {
      this.held.add(id);
    }

    for (const [name, version] of previous.heldVersions) {
      this.heldVersions.set(name, version);
    }
  }

  /** What the modules named by `ids` run now. */
  snapshot(ids: readonly string[]) {
    const evaluations = new Map<string, Evaluation>();
    for (const id of ids) {
      const node = this.getModuleById(id);
      const evaluation = node === undefined ? undefined : evaluationOf(node);
      if (evaluation !== undefined) {
        evaluations.set(id, evaluation);
      }
    }

    return {
      evaluations,
      urls: new Map(this.urlToIdModuleMap)
    } satisfies GraphSnapshot;
  }

  /** Has each url name the module it named in `snapshot`, and gives those Node loads itself what they had. */
  takeBackUrls({ evaluations, urls }: GraphSnapshot) {
    for (const [url, node] of urls) {
      this.urlToIdModuleMap.set(url, node);
    }

    for (const [id, { meta }] of evaluations) {
      const node = this.getModuleById(id);
      const isExternal = meta !== undefined && "externalize" in meta;
      if (node !== undefined && isExternal) {
        this.takeBack({
          node,
          evaluations
        });
      }
    }
  }

  /** Gives a module the evaluation it had in `snapshot`, without running it. */
  takeBack({ node, evaluations }: {
    node: ModuleNode;
    evaluations: GraphSnapshot["evaluations"];
  }) {
    const evaluation = evaluations.get(node.id);
    if (evaluation === undefined) {
      return;
    }

    this.previous.delete(node.id);
    assignEvaluation({
      node,
      evaluation
    });
  }
}

/**
 * Has an older exports object of a module read the bindings of its newest
 * evaluation. An export's name is a string; the one symbol there, the tag
 * that says "Module", never changes.
 */
export function repoint({ stale, current }: {
  stale: ModuleExports;
  current: ModuleExports;
}) {
  const bindings = Object.getOwnPropertyDescriptors(current);
  for (const name of Object.keys(stale)) {
    if (!(name in bindings)) {
      delete stale[name];
    }
  }

  for (const name of Object.keys(bindings)) {
    Object.defineProperty(stale, name, bindings[name] ?? {});
  }
}
