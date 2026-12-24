// What `@container scroll-state(...)` asks of scrolling: the sides a scroll
// viewer can still go to, the side it last went to, and whether it holds an item
// snapped. A viewer is listened to once, whatever number of elements asks.

import type { ContainerNative } from "./containers.ts";
import { type MediaCondition, ScrollFeature, ScrollSide } from "#src/css/parse/conditions/media.js";
import { identityOf } from "#src/winrt/native-identity.js";
import type { NativeValue } from "#src/winrt/native-value.js";

/** What finding the scroll viewer an item snaps in needs of a window: the seam of the item's answers, so they run under `node --test`. */
export interface SnapHost {
  /** The scroll viewer around an item, with all of a scroll viewer's members, or null. */
  viewerAround(item: object): object | null;
  /** Where an item is in what its scroll viewer scrolls, in px. */
  placeOf(input: {
    item: object;
    viewer: object;
  }): {
    readonly x: number;
    readonly y: number;
  };
  /** Lets go of a scroll viewer `viewerAround` gave. */
  release(viewer: object): void;
}

interface Axis {
  readonly offset: number;
  /** The farthest it scrolls. */
  readonly end: number;
  readonly viewport: number;
  /** WinUI's SnapPointsType, 0 for none, and SnapPointsAlignment: near, center, far. */
  readonly snapType: number;
  readonly snapAlignment: number;
}

interface Viewer {
  readonly control: object;
  readonly native: ContainerNative;
  readonly listeners: Set<() => void>;
  stop: () => void;
  settling: ReturnType<typeof setTimeout> | null;
  offsets: readonly [horizontal: number, vertical: number];
  /** The side each axis last went to. */
  readonly went: Map<"x" | "y", ScrollSide>;
  /** What was last told, to tell only what changed. */
  told: string;
}

// The settled position is the one half a tenth of a second passes at
const SETTLE_MILLISECONDS = 100;
// A pixel of the display is less than one of ours at every scale above 100%
const NEAR_ENOUGH = 1;
const CENTER = 1;
const FAR = 2;

const viewers = new Map<unknown, Viewer>();

function isObject(value: NativeValue): value is object {
  return typeof value === "object" && value !== null;
}

function numberOf({ control, property, native }: {
  control: object;
  property: string;
  native: ContainerNative;
}) {
  const value = native.read({
    control,
    property
  });
  return typeof value === "number" ? value : null;
}

function axisOf({ viewer, name, size, native }: {
  viewer: object;
  name: "horizontal" | "vertical";
  size: "Width" | "Height";
  native: ContainerNative;
}) {
  function read(property: string) {
    return numberOf({
      control: viewer,
      property,
      native
    }) ?? 0;
  }
  return {
    offset: read(`${name}Offset`),
    end: read(`scrollable${size}`),
    viewport: read(`viewport${size}`),
    snapType: read(`${name}SnapPointsType`),
    snapAlignment: read(`${name}SnapPointsAlignment`)
  } satisfies Axis;
}

function axesOf({ viewer, native }: {
  viewer: object;
  native: ContainerNative;
}) {
  return {
    x: axisOf({
      viewer,
      name: "horizontal",
      size: "Width",
      native
    }),
    y: axisOf({
      viewer,
      name: "vertical",
      size: "Height",
      native
    })
  };
}

function isViewer({ control, native }: {
  control: object;
  native: ContainerNative;
}) {
  return numberOf({
    control,
    property: "scrollableHeight",
    native
  }) !== null;
}

function sidesOf({ viewer, native }: {
  viewer: object;
  native: ContainerNative;
}) {
  const { x, y } = axesOf({
    viewer,
    native
  });
  return new Set([
    ...y.offset > 0 ? [ScrollSide.TOP] : [],
    ...y.offset < y.end - NEAR_ENOUGH / 2 ? [ScrollSide.BOTTOM] : [],
    ...x.offset > 0 ? [ScrollSide.LEFT] : [],
    ...x.offset < x.end - NEAR_ENOUGH / 2 ? [ScrollSide.RIGHT] : []
  ]);
}

function isAligned({ axis, start, size }: {
  axis: Axis;
  start: number;
  size: number;
}) {
  const shares = new Map([[CENTER, 1 / 2], [FAR, 1]]);
  const share = shares.get(axis.snapAlignment) ?? 0;
  const distance = start + size * share - axis.offset - axis.viewport * share;
  return axis.snapType !== 0 && Math.abs(distance) < NEAR_ENOUGH;
}

// The axes an item is snapped on in its scroll viewer.
function snappedAxes({ item, viewer, host, native }: {
  item: object;
  viewer: object;
  host: SnapHost;
  native: ContainerNative;
}) {
  const { x, y } = axesOf({
    viewer,
    native
  });
  const place = host.placeOf({
    item,
    viewer
  });
  const isOnX = isAligned({
    axis: x,
    start: place.x,
    size: numberOf({
      control: item,
      property: "actualWidth",
      native
    }) ?? 0
  });
  const isOnY = isAligned({
    axis: y,
    start: place.y,
    size: numberOf({
      control: item,
      property: "actualHeight",
      native
    }) ?? 0
  });
  return new Set<ScrollSide>([...isOnX ? [ScrollSide.X] : [], ...isOnY ? [ScrollSide.Y] : []]);
}

function tell(viewer: Viewer) {
  const { control, native, went, listeners, offsets } = viewer;
  const isSettled = viewer.settling === null;
  const told = [...sidesOf({
    viewer: control,
    native
  }), ...went.values(), ...isSettled ? offsets : []].join();
  const isSame = told === viewer.told;
  if (isSame) {
    return;
  }

  viewer.told = told;
  for (const listener of listeners) {
    listener();
  }
}

// The scroll viewer moved: which way, and whether it comes to rest here.
function moved(viewer: Viewer) {
  const { x, y } = axesOf({
    viewer: viewer.control,
    native: viewer.native
  });
  const [horizontal, vertical] = viewer.offsets;
  const isAcross = x.offset !== horizontal;
  const isAlong = y.offset !== vertical;
  if (isAcross) {
    viewer.went.set("x", x.offset > horizontal ? ScrollSide.RIGHT : ScrollSide.LEFT);
  }

  if (isAlong) {
    viewer.went.set("y", y.offset > vertical ? ScrollSide.BOTTOM : ScrollSide.TOP);
  }

  viewer.offsets = [x.offset, y.offset];
  clearTimeout(viewer.settling ?? undefined);
  viewer.settling = setTimeout(() => {
    viewer.settling = null;
    tell(viewer);
  }, SETTLE_MILLISECONDS);
  tell(viewer);
}

function startWatching({ control, native }: {
  control: object;
  native: ContainerNative;
}) {
  const { x, y } = axesOf({
    viewer: control,
    native
  });
  const viewer: Viewer = {
    control,
    native,
    listeners: new Set(),
    settling: null,
    offsets: [x.offset, y.offset],
    went: new Map(),
    told: "",
    stop: () => undefined
  };
  const content = native.read({
    control,
    property: "content"
  });
  // The size of the viewer and of what it scrolls decide how far there is to go
  const stops = [
    native.subscribe(control, "ViewChanged", () => moved(viewer)),
    native.subscribe(control, "SizeChanged", () => tell(viewer)),
    isObject(content) ? native.subscribe(content, "SizeChanged", () => tell(viewer)) : null
  ];
  viewer.stop = () => {
    clearTimeout(viewer.settling ?? undefined);
    for (const stop of stops) {
      stop?.();
    }
  };
  return viewer;
}

/** The scroll answers of containers, over the scroll viewers of a window. */
export function scrollStates(host: SnapHost) {
  // The scroll viewer around each item that is asked about: what `parent` reads has none of its members
  const around = new Map<unknown, object>();

  function isScrolled({ container, scroll, native }: {
    container: object;
    scroll: NonNullable<MediaCondition["scroll"]>;
    native: ContainerNative;
  }) {
    const { feature, side } = scroll;
    const identity = identityOf(container);
    const viewer = around.get(identity);
    const isSnapped = feature === ScrollFeature.SNAPPED;
    const isLoose = isSnapped && viewer === undefined;
    if (isLoose) {
      return side === ScrollSide.NONE;
    }

    const answers = {
      [ScrollFeature.SNAPPED]: () => snappedAxes({
        item: container,
        viewer: viewer ?? container,
        host,
        native
      }),
      [ScrollFeature.SCROLLED]: () => new Set(viewers.get(identity)?.went.values()),
      [ScrollFeature.SCROLLABLE]: () => sidesOf({
        viewer: container,
        native
      })
    };
    const sides: ReadonlySet<ScrollSide> = answers[feature]();
    return side === ScrollSide.NONE ? sides.size === 0 : sides.has(side);
  }

  // The scroll viewer a container's scroll state is about: itself, or the one an item is in.
  function viewerOf({ container, native }: {
    container: object;
    native: ContainerNative;
  }) {
    const isSelf = isViewer({
      control: container,
      native
    });
    if (isSelf) {
      return container;
    }

    const viewer = around.get(identityOf(container)) ?? host.viewerAround(container);
    const isFound = viewer !== null;
    if (isFound) {
      around.set(identityOf(container), viewer);
    }

    return viewer;
  }

  function follow({ container, native, handler }: {
    container: object;
    native: ContainerNative;
    handler: () => void;
  }) {
    const control = viewerOf({
      container,
      native
    });
    const isStill = control === null;
    if (isStill) {
      return null;
    }

    const identity = identityOf(control);
    const viewer = viewers.get(identity) ?? startWatching({
      control,
      native
    });
    viewers.set(identity, viewer);
    viewer.listeners.add(handler);
    return () => {
      viewer.listeners.delete(handler);
      const isLast = viewer.listeners.size === 0;
      if (isLast) {
        viewer.stop();
        viewers.delete(identity);
        for (const [item, found] of around) {
          const isHere = identityOf(found) === identity;
          if (isHere) {
            around.delete(item);
            host.release(found);
          }
        }
      }
    };
  }

  // An item is in a scroll viewer once it is in the tree, which its Loaded says.
  function watchScroll(input: Parameters<typeof follow>[0]) {
    const { container, native, handler } = input;
    let stop = follow(input);
    const isWaiting = stop === null;
    const stopWaiting = isWaiting ? native.subscribe(container, "Loaded", () => {
      stop ??= follow(input);
      handler();
    }) : null;
    return () => {
      stopWaiting?.();
      stop?.();
    };
  }
  return {
    isScrolled,
    watchScroll
  };
}
