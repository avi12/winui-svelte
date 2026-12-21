import type { ModuleRunner } from "vite/module-runner";

const BEFORE_PRUNE_EVENT = "vite:beforePrune";

type HmrClient = NonNullable<ModuleRunner["hmrClient"]>;

function isPrunePayload(value: unknown): value is { paths: string[] } {
  return typeof value === "object" && value !== null && "paths" in value && Array.isArray(value.paths);
}

/**
 * Forgets a module once no module imports it any more (Vite prunes it): its
 * dispose and prune handlers still run, but it is no longer a hot module of
 * the runner, so a later update for it (the file is deleted, or edited while
 * nothing loads it) is not fetched, which failed with "Failed to load url" on
 * every save once the file was gone. Imported again, it evaluates anew.
 *
 * @param options - The runner's HMR client and its evaluated modules.
 */
export function forgetPrunedModules({ hmrClient, evaluatedModules }: {
  readonly hmrClient: HmrClient;
  readonly evaluatedModules: ModuleRunner["evaluatedModules"];
}) {
  function forget(payload: unknown) {
    if (!isPrunePayload(payload)) {
      return;
    }

    for (const path of payload.paths) {
      hmrClient.hotModulesMap.delete(path);
      const node = evaluatedModules.getModuleByUrl(path);
      if (node !== undefined) {
        evaluatedModules.removeModule(node);
      }
    }
  }

  hmrClient.customListenersMap.set(BEFORE_PRUNE_EVENT, [
    ...hmrClient.customListenersMap.get(BEFORE_PRUNE_EVENT) ?? [],
    forget
  ]);
}
