import { isModuleExports, repoint } from "./swapping-modules.ts";
import type { ModuleExports, ModuleNode, SwappingModules } from "./swapping-modules.ts";
import type { ModuleEvaluator } from "vite/module-runner";

/** What the server answers for a module Node loads itself. */
export type ExternalAnswer = Omit<Extract<NonNullable<ModuleNode["meta"]>, { externalize: string }>, "id" | "url">;

const TAG = Symbol.toStringTag;
const FILE_URL_SCHEME = "file:";

function copyBindings(exports: ModuleExports) {
  const copy: ModuleExports = Object.create(null);
  for (const name of Object.keys(exports)) {
    Object.defineProperty(copy, name, {
      enumerable: true,
      configurable: true,
      get: () => exports[name]
    });
  }

  Object.defineProperty(copy, TAG, {
    value: "Module"
  });
  return copy;
}

/**
 * The namespace of a file Node loaded, as an object whose bindings can point
 * elsewhere: an importer holds it, and reads another version of the module
 * through it once that has loaded, without running again.
 */
export function swappableNamespace({ namespace, url }: {
  namespace: unknown;
  url: string;
}) {
  const isFile = url.startsWith(FILE_URL_SCHEME) && isModuleExports(namespace);
  return isFile ? copyBindings(namespace) : namespace;
}

/** Another version of a loaded external, ready to be handed to its importers. */
export interface IncomingExternal {
  readonly node: ModuleNode;
  readonly answer: ExternalAnswer;
  readonly held: ModuleExports;
  readonly current: ModuleExports;
}

/** Loads the new version of each external the thread holds; nothing of the running graph changes yet. */
export async function loadExternals({ answers, modules, evaluator }: {
  /** What the server answers now, by the id of the module it replaces. */
  answers: ReadonlyMap<string, ExternalAnswer>;
  modules: SwappingModules;
  evaluator: ModuleEvaluator;
}) {
  const incoming: IncomingExternal[] = [];
  for (const [id, answer] of answers) {
    const node = modules.getModuleById(id);
    const held: unknown = node?.exports;
    if (node === undefined) {
      continue;
    }

    if (!isModuleExports(held)) {
      continue;
    }

    const current: unknown = await evaluator.runExternalModule(answer.externalize);
    if (isModuleExports(current)) {
      incoming.push({
        node,
        answer,
        held,
        current
      });
    }
  }

  return incoming;
}

/** Hands the new versions to every importer; the returned function gives the older ones back. */
export function repointExternals(incoming: readonly IncomingExternal[]) {
  const before = incoming.map(({ node, held }) => ({
    node,
    held,
    meta: node.meta,
    bindings: Object.defineProperties(Object.create(null), Object.getOwnPropertyDescriptors(held))
  }));
  for (const { node, answer, held, current } of incoming) {
    repoint({
      stale: held,
      current
    });
    // Known by the id and the url it was first loaded by
    node.meta = {
      ...answer,
      id: node.meta?.id ?? node.id,
      url: node.meta?.url ?? node.url
    };
  }

  return () => {
    for (const { node, held, meta, bindings } of before) {
      repoint({
        stale: held,
        current: bindings
      });
      node.meta = meta;
    }
  };
}
