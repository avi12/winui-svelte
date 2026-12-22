// The scroll state an `@container scroll-state(...)` rule asks about: the edges
// of its scroll viewer a sticky element is held at. The window's sticky host
// publishes it as the scroll viewer moves; the queries of the elements under
// that element read it and listen for its changes.

import { identityOf } from "#src/winrt/native-identity.js";
import { StuckEdge } from "#src/css/parse/conditions/media.js";

const stuckEdges = new Map<unknown, ReadonlySet<StuckEdge>>();
const listeners = new Map<unknown, Set<() => void>>();

/** Says at which edges `control` is held now (none when it is let go); its listeners hear of a change. */
export function publishStuck({ control, edges }: {
  control: object;
  edges: ReadonlySet<StuckEdge>;
}) {
  const identity = identityOf(control);
  const previous = stuckEdges.get(identity) ?? new Set<StuckEdge>();
  const isSame = previous.size === edges.size && [...edges].every(edge => previous.has(edge));
  if (isSame) {
    return;
  }

  const isLetGo = edges.size === 0;
  if (isLetGo) {
    stuckEdges.delete(identity);
  } else {
    stuckEdges.set(identity, new Set(edges));
  }

  for (const listener of listeners.get(identity) ?? []) {
    listener();
  }
}

/** Whether `control` is held at this edge (for `none`, at no edge). */
export function isStuck({ control, edge }: {
  control: object;
  edge: StuckEdge;
}) {
  const edges = stuckEdges.get(identityOf(control));
  return edge === StuckEdge.NONE ? edges === undefined : edges?.has(edge) === true;
}

/** Calls `handler` each time the edges `control` is held at change; returns what stops it. */
export function watchStuck({ control, handler }: {
  control: object;
  handler: () => void;
}) {
  const identity = identityOf(control);
  const own = listeners.get(identity) ?? new Set();
  listeners.set(identity, own);
  own.add(handler);

  return () => {
    own.delete(handler);
    const isLast = own.size === 0;
    if (isLast) {
      listeners.delete(identity);
    }
  };
}
