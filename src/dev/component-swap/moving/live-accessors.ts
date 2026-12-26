import type { SvelteInternals } from "#src/dev/component-swap/internals.js";
import type { RowPlacer } from "#src/dev/component-swap/link-slot.js";
import type { PropAccess } from "#src/dev/component-swap/slot.js";
import { createLiveProps } from "./live-props.ts";
import type { LiveProps } from "./live-props.ts";

/**
 * The props of the components that can move, and the accessors Svelte makes of
 * their bindable ones.
 *
 * @param options - The Svelte runtime, and what finds the rows of lists.
 * @returns `propsOf`, for a component about to be made, and `bindable`, for each prop it reads by an accessor.
 */
export function createLiveAccessors({ svelte, placeRows }: {
  readonly svelte: SvelteInternals;
  readonly placeRows: () => RowPlacer;
}) {
  const liveByProps = new WeakMap<object, LiveProps>();

  function propsOf(props: object) {
    const live = createLiveProps({
      svelte,
      props,
      placeRows
    });
    liveByProps.set(live.props, live);
    return live;
  }

  // The accessor of a prop is made for one that is bound or for one that is
  // not; when a version of the parent changes that, so must the accessor.
  function bindable({ props, key, make }: PropAccess) {
    const live = liveByProps.get(props);
    const owner = svelte.activeEffect;
    const isFollowed = live !== undefined && owner !== null;
    if (!isFollowed) {
      return undefined;
    }

    let accessor = make();
    let wasBound = live.isBound(key);
    return (...values: unknown[]) => {
      const isBound = live.isBound(key);
      if (isBound !== wasBound) {
        wasBound = isBound;
        accessor = svelte.runIn({
          effect: owner,
          run: make
        });
      }

      return accessor(...values);
    };
  }

  return {
    propsOf,
    bindable
  };
}
