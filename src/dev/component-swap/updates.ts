import type { SvelteInternals } from "./internals.ts";
import { isSameComponent } from "./moving/equal-code.ts";
import type { Update } from "./slot.ts";

/**
 * Decides when a version of a component that evaluated goes on screen. One
 * that is no other than the version there is not mounted: a package that was
 * built again evaluates all its components, and an open overlay among them
 * would close. Svelte takes no version while it applies changes (a native call
 * may have run the loop meanwhile); it does once those are on screen.
 *
 * @param options - The Svelte runtime, and whether a version must mount whatever it is equal to, as the one on screen, or one in it, could not.
 * @returns What `hmr.js` calls for each version: it takes the version, the source it goes in, and what puts it there.
 */
export function createUpdates({ svelte, isRetry }: {
  readonly svelte: SvelteInternals;
  readonly isRetry: (component: object) => boolean;
}) {
  // By the source of what is shown: a version that waited is not to replace a later one
  const latest = new WeakMap<object, unknown>();

  function putOnScreen({ shown, next, apply }: Update) {
    const isShown = typeof shown.v === "function" && !isRetry(shown.v) && isSameComponent({
      svelte,
      shown: shown.v,
      next
    });
    if (isShown) {
      return;
    }

    const isBusy = svelte.isFlushing || svelte.activeEffect !== null || svelte.activeReaction !== null;
    if (!isBusy) {
      apply();
      return;
    }

    setImmediate(() => {
      if (latest.get(shown) === next) {
        putOnScreen({
          shown,
          next,
          apply
        });
      }
    });
  }

  return (update: Update) => {
    latest.set(update.shown, update.next);
    putOnScreen(update);
  };
}
