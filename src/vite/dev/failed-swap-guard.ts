import type { ModuleRunner } from "vite/module-runner";

type HmrClient = NonNullable<ModuleRunner["hmrClient"]>;

/**
 * Keeps a swap whose import throws from wedging the window: the code on screen
 * stays, the real error is the one reported, and later edits still swap.
 */
export function guardFailedSwaps(hmrClient: HmrClient) {
  // When a swap's import throws, Vite swallows it and still runs Svelte's accept callback with an
  // undefined module, which throws "reading 'default'" and hides the real error. Note the failure
  // and skip the callback: the code on screen stays, and the real error is the one reported.
  let isImportFailed = false;
  // Both are private in Vite's types, but are the seams the update goes through
  type Update = Parameters<typeof hmrClient.notifyListeners>[1];
  const importUpdatedModule: (update: Update) => Promise<unknown> = hmrClient["importUpdatedModule"].bind(hmrClient);
  const fetchUpdate: (update: Update) => Promise<(() => void) | undefined> = hmrClient["fetchUpdate"].bind(hmrClient);
  Object.assign(hmrClient, {
    async importUpdatedModule(update: Update) {
      try {
        return await importUpdatedModule(update);
      } catch (error) {
        isImportFailed = true;
        throw error;
      }
    },
    async fetchUpdate(update: Update) {
      // Evaluating a module again clears what it accepted; a module that then fails to evaluate
      // never accepts again, so its later edits would be ignored without a word. Put them back.
      type Callbacks = NonNullable<ReturnType<typeof hmrClient.hotModulesMap.get>>["callbacks"];
      const accepted = new Map<string, Callbacks>();
      for (const [path, mod] of hmrClient.hotModulesMap) {
        accepted.set(path, [...mod.callbacks]);
      }

      isImportFailed = false;
      const apply = await fetchUpdate(update);
      const isFailed = isImportFailed;
      if (isFailed) {
        for (const [path, callbacks] of accepted) {
          const mod = hmrClient.hotModulesMap.get(path);
          if (mod === undefined) {
            hmrClient.hotModulesMap.set(path, {
              id: path,
              callbacks
            });
          } else {
            mod.callbacks = callbacks;
          }
        }
      }

      if (apply === undefined) {
        return apply;
      }

      return () => isFailed ? undefined : apply();
    }
  });
}
