import { isInsideFolder, PACKAGE_CODE_FOLDER, packageFolders } from "#src/vite/hot-swap/package-folders.js";
import { inOneGo } from "#src/vite/dev/swap/one-go.js";
import type { SwappingModuleRunner } from "#src/vite/hot-swap/swapping-runner.js";
import path from "node:path";

/**
 * A thread whose modules no longer agree with each other (a swap that failed
 * inside the hot swap runtime, a binding read before it was
 * initialised, or one file loaded as two modules) rebuilds its module graph
 * in place: a runner with an empty registry evaluates every module again, as
 * a swap of each. Each module finds the state it kept in `import.meta.hot.data`
 * (handed over from the old runner), the forwarders that live callbacks hold
 * run the new code, the exports objects importers hold are re-pointed, and a
 * Svelte component takes its new code through its own hot update, onto the
 * native host it is mounted on. Native objects never reload: a native module
 * is Node's, loaded once per process.
 */
const SOURCE_FOLDER_NAME = "src";
const SOURCE_EXTENSION = ".ts";
const BUILT_EXTENSION = ".js";
const COMPONENT_EXTENSION = ".svelte";
const QUERY_MARK = "?";
const NODE_MODULES_SEGMENT = "/node_modules/";
const UNINITIALISED = /before initiali[sz]ation/u;
const RUNTIME_FOLDER = path.join("vite", "hot-swap");

type ModuleNode = Parameters<SwappingModuleRunner["evaluatedModules"]["invalidateModule"]>[0];

function codeFolders() {
  return [PACKAGE_CODE_FOLDER, ...packageFolders()];
}

/** Where a module's file sits once canonical: a package source file stands for the built file it compiles to. */
function canonicalFile(file: string) {
  const normalized = path.normalize(file);
  for (const folder of packageFolders()) {
    const sources = path.join(path.dirname(folder), SOURCE_FOLDER_NAME);
    const isSource = isInsideFolder({
      file: normalized,
      folder: sources
    }) && normalized.endsWith(SOURCE_EXTENSION);
    if (isSource) {
      const relative = path.relative(sources, normalized);
      return path.join(folder, `${relative.slice(0, -SOURCE_EXTENSION.length)}${BUILT_EXTENSION}`).toLowerCase();
    }
  }

  return normalized.toLowerCase();
}

function isLoadedCode(node: ModuleNode) {
  const { meta } = node;
  return meta !== undefined && !("externalize" in meta) && !node.id.includes(QUERY_MARK);
}

/**
 * The modules loaded twice: one file under two ids (a package file and its
 * source, which a half written build's source alias import loaded), each copy
 * holding state of its own.
 *
 * @returns The ids of every copy past the first of each file.
 */
export function duplicateModules(runner: SwappingModuleRunner) {
  const seen = new Set<string>();
  const extra: string[] = [];
  for (const node of runner.evaluatedModules.idToModuleMap.values()) {
    if (!isLoadedCode(node)) {
      continue;
    }

    const file = canonicalFile(node.file);
    if (seen.has(file)) {
      extra.push(node.id);
      continue;
    }

    seen.add(file);
  }

  return extra;
}

/**
 * Whether a swap that failed this way leaves the thread inconsistent: a
 * binding read before it was initialised (an import loop through a module
 * that is evaluating again), or a failure of the hot swap runtime itself. A
 * module whose own new code throws is not: its swap rolls back, and the
 * thread goes on with the code it had.
 */
export function isInconsistentFailure({ file, error }: {
  file: string;
  error: unknown;
}) {
  const isUninitialised = error instanceof ReferenceError && UNINITIALISED.test(error.message);
  return isUninitialised || isRuntimeFile(file);
}

/** Whether `file` is the hot swap runtime's own code. */
export function isRuntimeFile(file: string) {
  return codeFolders().some(folder => isInsideFolder({
    file: path.normalize(file),
    folder: path.join(folder, RUNTIME_FOLDER)
  }));
}

/** Whether a module sits in the package's own code, components included. */
export function isInPackage(node: ModuleNode) {
  return packageFolders().some(folder => isInsideFolder({
    file: path.normalize(node.file),
    folder
  }));
}

/**
 * Whether a module is the package's own code. Its modules do nothing as they
 * evaluate, so all of them can be new before the first module that uses them
 * runs; its components are left out, since each takes its new code by its own
 * hot update.
 */
export function isPackageCode(node: ModuleNode) {
  return isLoadedCode(node) && isInPackage(node) && !node.file.endsWith(COMPONENT_EXTENSION);
}

function isDependency(node: ModuleNode) {
  const isInNodeModules = node.file.replaceAll("\\", "/").includes(NODE_MODULES_SEGMENT);
  return isLoadedCode(node) && isInNodeModules && !isInPackage(node);
}

/**
 * A dependency's module (Svelte's runtime, a library) is not the app's or the
 * package's: it is never swapped, and a second evaluation of it would be a
 * second copy with state of its own (Svelte's scheduler and its hot update
 * symbol). `fresh` takes the evaluation `previous` has.
 *
 * @returns The urls of the modules kept.
 */
function keepDependencies({ previous, fresh }: {
  previous: SwappingModuleRunner;
  fresh: SwappingModuleRunner;
}) {
  const kept = new Set<string>();
  for (const node of previous.evaluatedModules.idToModuleMap.values()) {
    const isKept = previous.isHeld(node) || isDependency(node);
    if (!isKept) {
      continue;
    }

    const copy = fresh.evaluatedModules.ensureModule(node.id, node.url);
    Object.assign(copy, {
      meta: node.meta,
      map: node.map,
      exports: node.exports,
      promise: node.promise,
      evaluated: node.evaluated
    });
    for (const id of node.imports) {
      copy.imports.add(id);
    }

    kept.add(node.url);
  }

  return kept;
}

type HotClient = NonNullable<SwappingModuleRunner["hmrClient"]>;

// By its resolved file where it has one: a bare specifier's url resolves
// from an importer the first import had and this one does not.
function targetOf(node: ModuleNode) {
  return path.isAbsolute(node.id) ? node.id : node.url;
}

/**
 * Evaluates the package's code again in `fresh`, then each module nothing
 * imports; the rest follow through their imports.
 */
async function importAgain({ previous, fresh }: {
  previous: SwappingModuleRunner;
  fresh: SwappingModuleRunner;
}) {
  const copies = new Set(duplicateModules(previous));
  const nodes = [...previous.evaluatedModules.idToModuleMap.values()].filter(node => isLoadedCode(node) && !copies.has(node.id));
  const ordered = [...nodes.filter(isPackageCode), ...nodes.filter(node => node.importers.size === 0)];
  await inOneGo({
    runner: fresh,
    targets: ordered.map(targetOf),
    async run() {
      for (const node of ordered) {
        await fresh.import(targetOf(node)).catch((error: unknown) => {
          throw new Error(`${node.url} (${node.id}) did not evaluate again`, { cause: error });
        });
      }
    }
  });
}

/**
 * A module that handles its own updates (a Svelte component) takes its new
 * code as from a hot update, so what is mounted stays on its native host.
 */
async function acceptAgain({ before, fresh, kept }: {
  before: HotClient;
  fresh: SwappingModuleRunner;
  kept: ReadonlySet<string>;
}) {
  const callbacks = [...before.hotModulesMap].filter(([owner]) => !kept.has(owner)).flatMap(([, hot]) => hot.callbacks);
  for (const { deps, fn } of callbacks) {
    const modules = deps.map(url => fresh.evaluatedModules.getModuleByUrl(url)?.exports);
    const isEvaluated = modules.every(exports => exports !== undefined);
    if (isEvaluated) {
      await fn(modules);
    }
  }
}

/**
 * Evaluates every module `previous` holds again in `fresh`, a runner with an
 * empty registry, keeping each module's state (see the top of this file). A
 * second copy of a file is left behind.
 */
export async function rebuildGraph({ previous, fresh }: {
  previous: SwappingModuleRunner;
  fresh: SwappingModuleRunner;
}) {
  const before = previous.hmrClient;
  const after = fresh.hmrClient;
  if (before === undefined || after === undefined) {
    return;
  }

  const kept = keepDependencies({
    previous,
    fresh
  });
  // In order: each module is told it is about to be replaced, as a hot update tells it.
  const disposers = [...before.disposeMap].filter(([url]) => !kept.has(url));
  for (const [url, dispose] of disposers) {
    await dispose(before.dataMap.get(url));
  }

  for (const [url, data] of before.dataMap) {
    after.dataMap.set(url, data);
  }

  fresh.inherit(previous);
  await importAgain({
    previous,
    fresh
  });
  await acceptAgain({
    before,
    fresh,
    kept
  });
}
