import type { SvelteInternals } from "#src/dev/component-swap/internals.js";
import type { Effect } from "#src/dev/component-swap/records.js";
import type { ComponentContext } from "#src/dev/component-swap/slot.js";

// The rows of a list are mounted one by one as the control asks for them, each
// a tree of effects of its own. What is written in a row still belongs to the
// component that writes the row's snippet, so each such tree is known by the
// list it is in, and the swap goes from the one to the other.

/** Where a tree of its own belongs. */
interface Placed {
  readonly context: ComponentContext | null;
  readonly effect: Effect;
  readonly key: string;
}

/** The trees of the rows, and what they are in. */
export interface RowRoots {
  /** The context around another, through the list a row is in. */
  readonly contextAround: (context: ComponentContext) => ComponentContext | null;

  /** The effect around another, through the list a row is in. */
  readonly effectAround: (effect: Effect) => Effect | null;

  /** The key of the row an effect is the root of. */
  readonly keyOf: (effect: Effect) => string | undefined;

  /** The roots of the rows that were made in an effect. */
  readonly rootsIn: (effect: Effect) => Iterable<Effect>;
}

function rootOf(effect: Effect) {
  let root = effect;
  while (root.parent !== null) {
    root = root.parent;
  }

  return root;
}

/** The rows of every list of one Svelte runtime. */
export function createRowRoots(svelte: SvelteInternals) {
  const listOfContext = new WeakMap<ComponentContext, Placed>();
  const listOfRoot = new WeakMap<Effect, Placed>();
  const rootsOfEffect = new WeakMap<Effect, Set<Effect>>();
  let mounting: Placed | undefined;

  function placeRows() {
    const effect = svelte.activeEffect;
    const context = svelte.componentContext;
    function place<Row>({ key, mount }: { readonly key: string; readonly mount: () => Row }) {
      if (effect === null) {
        return mount();
      }

      const outer = mounting;
      mounting = {
        context,
        effect,
        key
      };
      try {
        return mount();
      } finally {
        mounting = outer;
      }
    }

    return place;
  }

  // The first context made while a row mounts is its root's
  function entered(context: ComponentContext) {
    const placed = mounting;
    const effect = svelte.activeEffect;
    mounting = undefined;
    const isRow = placed !== undefined && effect !== null;
    if (!isRow) {
      return;
    }

    const root = rootOf(effect);
    const roots = rootsOfEffect.get(placed.effect) ?? new Set();
    rootsOfEffect.set(placed.effect, roots);
    roots.add(root);
    listOfRoot.set(root, placed);
    listOfContext.set(context, placed);
    svelte.teardown(() => {
      roots.delete(root);
    });
  }

  const rows: RowRoots = {
    contextAround: context => context.p ?? listOfContext.get(context)?.context ?? null,
    effectAround: effect => effect.parent ?? listOfRoot.get(effect)?.effect ?? null,
    keyOf: effect => listOfRoot.get(effect)?.key,
    rootsIn: effect => rootsOfEffect.get(effect) ?? []
  };
  return {
    ...rows,
    placeRows,
    entered
  };
}
