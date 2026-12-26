import type { Effect, LiveChild } from "#src/dev/component-swap/records.js";
import type { RowRoots } from "./row-roots.ts";

/** Which components on screen are not all their last version says. */
export type Unwell = ReturnType<typeof createUnwell>;

/**
 * The components on screen that are not all their last version says: one whose
 * last version could not mount, and one with an effect that threw, which
 * Svelte does not run again. A save around them puts them right.
 *
 * @param effectAround - What an effect is in, a list's rows included.
 */
export function createUnwell(effectAround: RowRoots["effectAround"]) {
  // The effects that components' versions are mounted in
  const hosts = new WeakMap<Effect, LiveChild>();
  const failed = new WeakSet();
  const behind = new Set<LiveChild>();
  const broken = new Set<LiveChild>();

  function hostsAround(effect: Effect | null) {
    const around: LiveChild[] = [];
    for (let current = effect; current !== null; current = effectAround(current)) {
      const child = hosts.get(current);
      if (child !== undefined) {
        around.push(child);
      }
    }

    return around;
  }

  // Whether any of these components is in one of which this holds
  function isAnyInside({ children, isIt }: {
    readonly children: Set<LiveChild>;
    readonly isIt: (around: LiveChild) => boolean;
  }) {
    for (const child of children) {
      if (child.record?.isLive !== true) {
        children.delete(child);
      }
    }

    return [...children].some(child => hostsAround(child.block ?? null).some(isIt));
  }

  return {
    isHost: (effect: Effect) => hosts.has(effect),
    /** Notes the effect a component's versions are mounted in. */
    host({ effect, child }: { readonly effect: Effect; readonly child: LiveChild }) {
      hosts.set(effect, child);
    },
    /** A version of a component could not mount. */
    failedToMount({ child, component }: { readonly child: LiveChild; readonly component: object }) {
      failed.add(component);
      behind.add(child);
    },
    /** An effect threw, and what it was to do is not done. */
    threw(effect: Effect) {
      const [child] = hostsAround(effect);
      if (child !== undefined) {
        broken.add(child);
      }
    },
    /** A version of a component is on screen. */
    mounted(child: LiveChild) {
      behind.delete(child);
      broken.delete(child);
    },
    /** Whether a later version of a component could not mount: it is to be tried again once it is given other props. */
    isBehind: (child: LiveChild) => behind.has(child),
    /** Whether a version of a component must mount though it is no other than the one on screen. */
    isRetry(shown: object) {
      function isIt(around: LiveChild) {
        return around.record?.component === shown;
      }

      return failed.has(shown) || [behind, broken].some(children => isAnyInside({
        children,
        isIt
      }));
    },
    /** Whether a component, or one in it, can only be put right by making it again. */
    isBroken: (child: LiveChild) => isAnyInside({
      children: broken,
      isIt: around => around === child
    })
  };
}
