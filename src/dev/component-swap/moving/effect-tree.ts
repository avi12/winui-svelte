import type { RenderedNode } from "#src/dev/component-swap/internals.js";
import type { Boundary, Effect } from "#src/dev/component-swap/records.js";

// Svelte's effect tree, as a component's effect is taken from one parent and
// given to another. Svelte exports half of this and only in some releases.

/** Puts an effect among its parent's children, in front of `next` or last. */
export function linkBefore({ effect, parent, next }: {
  readonly effect: Effect;
  readonly parent: Effect;
  readonly next: Effect | null;
}) {
  const prev = next === null ? parent.last : next.prev;
  effect.parent = parent;
  effect.prev = prev;
  effect.next = next;

  if (prev === null) {
    parent.first = effect;
  } else {
    prev.next = effect;
  }

  if (next === null) {
    parent.last = effect;
  } else {
    next.prev = effect;
  }
}

/** Takes an effect out of its parent's children. */
export function unlink(effect: Effect) {
  const { parent, prev, next } = effect;
  if (prev !== null) {
    prev.next = next;
  }

  if (next !== null) {
    next.prev = prev;
  }

  if (parent?.first === effect) {
    parent.first = next;
  }

  if (parent?.last === effect) {
    parent.last = prev;
  }
}

/** The effects right inside an effect, in order. */
export function childrenOf(effect: Effect) {
  const children: Effect[] = [];
  for (let child = effect.first; child !== null; child = child.next) {
    children.push(child);
  }

  return children;
}

/** An effect and all those inside it. */
export function effectsOf(effect: Effect) {
  const effects = [effect];
  // Grows as it goes: what is in each follows
  for (const around of effects) {
    effects.push(...childrenOf(around));
  }

  return effects;
}

/**
 * Puts an effect, and those in it, in another `<svelte:boundary>`: a new
 * version of the template around it made another one.
 *
 * @param options - The effect, and the boundary around its new place.
 */
export function moveToBoundary({ effect: moved, boundary }: {
  readonly effect: Effect;
  readonly boundary: Boundary | null;
}) {
  const before = moved.b;
  if (before === boundary) {
    return;
  }

  for (const effect of effectsOf(moved)) {
    if (effect.b === before) {
      effect.b = boundary;
    } else if (effect.b?.parent === before) {
      effect.b.parent = boundary;
    }
  }
}

/** The nodes an effect rendered: its own range, or those of the effects in it. */
export function nodesOf(effect: Effect) {
  const nodes: RenderedNode[] = [];
  if (effect.nodes === null) {
    for (const child of childrenOf(effect)) {
      nodes.push(...nodesOf(child));
    }

    return nodes;
  }

  const { start, end } = effect.nodes;
  for (let node = start; node !== null; node = node === end ? null : node.nextSibling) {
    nodes.push(node);
  }

  return nodes;
}

/**
 * Keeps the effects around nodes that move from naming one of them as their
 * first or last node: such an effect would take the wrong nodes off the screen
 * when it ends.
 *
 * @param options - The innermost effect around the nodes, the nodes, and the one that stays in their place.
 * @returns What names the nodes again, once they are back.
 */
export function replaceBounds({ from, nodes, mark }: {
  readonly from: Effect | null;
  readonly nodes: ReadonlySet<RenderedNode | null>;
  readonly mark: RenderedNode;
}) {
  const restores: (() => void)[] = [];
  for (let effect = from; effect !== null; effect = effect.parent) {
    const bounds = effect.nodes;
    const isBounded = bounds !== null && (nodes.has(bounds.start) || nodes.has(bounds.end));
    if (isBounded) {
      const { start, end } = bounds;
      bounds.start = nodes.has(start) ? mark : start;
      bounds.end = nodes.has(end) ? mark : end;
      restores.push(() => {
        bounds.start = start;
        bounds.end = end;
      });
    }
  }

  return () => {
    for (const restore of restores) {
      restore();
    }
  };
}
