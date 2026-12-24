// What an anchored element is while it is in a canvas: placed again when a size
// or its margins change, and every property it wrote cleared when let go. Apart
// from WinUI so this runs under `node --test`.

import { anchorAxis } from "./anchor-geometry.ts";
import type { Anchor } from "./anchor-write.ts";
import type { StickyPin } from "#src/css/translate/sticky/sticky-lifecycle.js";

/** The properties an anchor writes. */
export const AnchorProperty = {
  LEFT: "left",
  TOP: "top",
  WIDTH: "width",
  HEIGHT: "height"
} as const;
/** One of the properties an anchor writes. */
export type AnchorProperty = typeof AnchorProperty[keyof typeof AnchorProperty];

/** A width and a height in px. */
interface Extent {
  readonly width: number;
  readonly height: number;
}

/** What anchoring asks of an element in a canvas. */
export interface AnchorSurface {
  /** The parent's size, the element's desired size and the sum of its margins on each axis. */
  measure(): {
    parent: Extent;
    desired: Extent;
    margin: Extent;
  };
  write(input: {
    property: AnchorProperty;
    value: number;
  }): void;
  clear(property: AnchorProperty): void;
  /** Hears the parent and the element change size; returns what removes both. */
  onSizeChanged(handler: () => void): () => void;
  release(): void;
}

/** Places the element and keeps it placed; `refresh` is for what raises no size change. */
export function anchorPin({ anchor, surface }: {
  anchor: Anchor;
  surface: AnchorSurface;
}) {
  const written = new Map<AnchorProperty, number>();
  function isAuto(side: string) {
    return anchor.autoMargins?.includes(side) === true;
  }

  function refresh() {
    const { parent, desired, margin } = surface.measure();
    const horizontal = anchorAxis({
      near: anchor.left,
      far: anchor.right,
      hasSize: anchor.hasWidth,
      parentSize: parent.width,
      desiredSize: desired.width,
      margin: margin.width,
      isNearAuto: isAuto("left"),
      isFarAuto: isAuto("right")
    });
    const vertical = anchorAxis({
      near: anchor.top,
      far: anchor.bottom,
      hasSize: anchor.hasHeight,
      parentSize: parent.height,
      desiredSize: desired.height,
      margin: margin.height,
      isNearAuto: isAuto("top"),
      isFarAuto: isAuto("bottom")
    });
    const values = [
      [AnchorProperty.LEFT, horizontal.position],
      [AnchorProperty.TOP, vertical.position],
      [AnchorProperty.WIDTH, horizontal.size],
      [AnchorProperty.HEIGHT, vertical.size]
    ] as const;
    for (const [property, value] of values) {
      const isUnchanged = value === null || written.get(property) === value;
      if (isUnchanged) {
        continue;
      }

      written.set(property, value);
      surface.write({
        property,
        value
      });
    }
  }

  const stopSizes = surface.onSizeChanged(refresh);
  refresh();
  return {
    refresh,
    release() {
      stopSizes();
      for (const property of written.keys()) {
        surface.clear(property);
      }

      written.clear();
      surface.release();
    }
  } satisfies StickyPin;
}
