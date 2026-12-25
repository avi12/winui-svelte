import type { RevalidationOptions } from "#src/vite/dev/live/revalidate.js";
import { hasInvoke, isCompiled } from "#src/vite/dev/swap/current-code.js";
import type { SwappingModuleRunner } from "#src/vite/hot-swap/swapping-runner.js";

const FETCH_MODULE = "fetchModule";

function isOptions(value: unknown): value is RevalidationOptions {
  return typeof value === "object" && value !== null;
}

/**
 * Has `runner` keep each module of a held package (`held-packages.ts`) it has
 * loaded, whatever the server answers for it: an app module that is saved
 * after such a package changed asks for its imports again, and would bring
 * the other version in with them.
 */
export function holdPackages(runner: SwappingModuleRunner) {
  const connected: unknown = runner;
  if (!hasInvoke(connected)) {
    return;
  }

  const { transport } = connected;
  const invoke = transport.invoke.bind(transport);
  transport.invoke = async (name, data) => {
    const [url, , options] = data;
    const isImport = name === FETCH_MODULE && isOptions(options) && options.isRevalidation !== true;
    if (!isImport) {
      return invoke(name, data);
    }

    const loaded = runner.evaluatedModules.getModuleByUrl(String(url));
    const isKept = options.cached === true && loaded !== undefined && runner.isHeld(loaded);
    if (isKept) {
      return { cache: true };
    }

    const answer = await invoke(name, data);
    // The same module by a url it was not asked for by before
    const node = isCompiled(answer) ? runner.evaluatedModules.getModuleById(answer.id) : undefined;
    const isHeld = node?.meta !== undefined && runner.isHeld(node);
    return isHeld ? {
      ...node.meta,
      invalidate: false
    } : answer;
  };
}
