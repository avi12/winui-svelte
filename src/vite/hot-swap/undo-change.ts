import type { GraphSnapshot, ModuleNode, SwappingModules } from "./swapping-modules.ts";
import { hasInvoke } from "#src/vite/dev/swap/current-code.js";
import type { ModuleRunner } from "vite/module-runner";

const FETCH_MODULE = "fetchModule";

function isCachedAsk(options: unknown) {
  return typeof options === "object" && options !== null && "cached" in options && options.cached === true;
}

/**
 * Answers what `runner` asks for from the code it ran before a change, so
 * that undoing the change needs nothing of the server: a module in `changed`
 * gets its older code, any other the thread has loaded stays as it is.
 *
 * @returns What gives the runner its line to the server back.
 */
function answerFromSnapshot({ runner, evaluations, changed }: {
  runner: ModuleRunner;
  evaluations: GraphSnapshot["evaluations"];
  /** The ids of the modules that run their older code again. */
  changed: ReadonlySet<string>;
}) {
  const connected: unknown = runner;
  if (!hasInvoke(connected)) {
    throw new Error("the module runner has no line to answer on, so the change cannot be taken back");
  }

  const { transport } = connected;
  const { invoke } = transport;
  // Said to be new once, so that the runner drops the update handlers of the code it replaces
  const given = new Set<string>();
  transport.invoke = async (name, data) => {
    const [url, , options] = data;
    const node = name === FETCH_MODULE ? runner.evaluatedModules.getModuleByUrl(String(url)) : undefined;
    if (node === undefined) {
      return invoke(name, data);
    }

    const isLoaded = node.meta !== undefined;
    const isKept = isLoaded && isCachedAsk(options);
    if (isKept) {
      return { cache: true };
    }

    const meta = changed.has(node.id) ? evaluations.get(node.id)?.meta : node.meta;
    if (meta === undefined) {
      return invoke(name, data);
    }

    const isFirst = !isLoaded && !given.has(node.id);
    given.add(node.id);
    return {
      ...meta,
      invalidate: isFirst
    };
  };
  return () => {
    transport.invoke = invoke;
  };
}

/** Tells each module that it is about to be replaced, in order, as a hot update tells it. */
export async function disposeModules({ runner, nodes }: {
  runner: ModuleRunner;
  nodes: readonly ModuleNode[];
}) {
  for (const { url } of nodes) {
    const dispose = runner.hmrClient?.disposeMap.get(url);
    await dispose?.(runner.hmrClient?.dataMap.get(url));
  }
}

/**
 * Takes a change back by running the code of before again: state a module
 * moved to its new code moves back by the same rules, and what a disposed
 * module had set up is set up anew, which handing the older evaluation back
 * would not do. A component whose handler took the new code is handed the
 * older one the same way.
 */
export async function undoChange({ runner, modules, snapshot, disposers, always, accepted }: {
  runner: ModuleRunner;
  modules: SwappingModules;
  snapshot: GraphSnapshot;
  /** The handlers of before, which have run already. */
  disposers: ReadonlyMap<string, unknown>;
  /** The ids of the modules that were disposed, whether or not new code ran. */
  always: ReadonlySet<string>;
  /** The urls of the modules whose own update handler took the new code. */
  accepted: readonly string[];
}) {
  const { evaluations } = snapshot;
  const { hmrClient } = runner;
  const handlers = accepted.map(url => ({
    url,
    callbacks: (hmrClient?.hotModulesMap.get(url)?.callbacks ?? []).filter(({ deps }) => deps.includes(url))
  }));
  modules.takeBackUrls(snapshot);
  const nodes = [...evaluations].flatMap(([id, { meta }]) => {
    const node = modules.getModuleById(id);
    const isChanged = node !== undefined && (always.has(id) || node.meta !== meta);
    return isChanged ? [node] : [];
  });
  const giveBack = answerFromSnapshot({
    runner,
    evaluations,
    changed: new Set(nodes.map(node => node.id))
  });
  try {
    await disposeModules({
      runner,
      nodes: nodes.filter(({ url }) => hmrClient?.disposeMap.get(url) !== disposers.get(url))
    });
    for (const node of nodes) {
      modules.invalidateModule(node);
    }

    for (const node of nodes) {
      // Code that does not run twice goes on as it first ran
      await runner.import(node.url).catch(() => modules.takeBack({
        node,
        evaluations
      }));
    }

    for (const { url, callbacks } of handlers) {
      const exports = modules.getModuleByUrl(url)?.exports;
      for (const { deps, fn } of callbacks) {
        fn(deps.map(dependency => dependency === url ? exports : undefined));
      }
    }
  } finally {
    giveBack();
  }
}
