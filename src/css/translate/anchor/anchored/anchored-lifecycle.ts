import type { StickyPin } from "#src/css/translate/sticky/sticky-lifecycle.js";
import { Visibility } from "./anchored-box.ts";
import type { AnchoredBox } from "./anchored-box.ts";
import { placeBox } from "./anchored-geometry.ts";
import type { Rectangle, Surroundings } from "./anchored-geometry.ts";

// What an element placed by an anchor is while it is in a canvas: placed again
// after a layout and as its anchor scrolls, every property it wrote cleared when
// let go. Apart from WinUI so this runs under `node --test`.

/** The properties a placed element is written with. */
export const PlacedProperty = {
  LEFT: "left",
  TOP: "top",
  WIDTH: "width",
  HEIGHT: "height",
  MIN_WIDTH: "minWidth",
  MIN_HEIGHT: "minHeight",
  MAX_WIDTH: "maxWidth",
  MAX_HEIGHT: "maxHeight"
} as const;

/** One of the properties in `PlacedProperty`. */
export type PlacedProperty = (typeof PlacedProperty)[keyof typeof PlacedProperty];

/** What placing by an anchor asks of an element in a canvas. */
export interface AnchoredSurface {
  /** The canvas, or the window it is in for a fixed element, in the canvas's coordinates. */
  container(isFixed: boolean): Rectangle;
  /** The element's desired size without its margins, and the margins a panel leaves before it. */
  measure(): {
    readonly desired: Surroundings["desired"];
    readonly margin: {
      readonly left: number;
      readonly top: number;
    };
  };
  /** Where an anchor is, in the canvas's coordinates, and whether what scrolls around it shows any of it. */
  anchor(name: string): {
    readonly rectangle: Rectangle;
    readonly isVisible: boolean;
  } | null;
  write(input: {
    property: PlacedProperty;
    value: number;
  }): void;
  clear(property: PlacedProperty): void;
  /** Hides the element without taking it out of the layout, or shows it again. */
  setHidden(isHidden: boolean): void;
  /** Hears an anchor scroll, come or go; returns what stops it. */
  onAnchorsMoved(handler: () => void): () => void;
  release(): void;
}

function isShown({ box, isFitting, hasAnchor, isAnchorVisible }: {
  box: AnchoredBox;
  isFitting: boolean;
  hasAnchor: boolean;
  isAnchorVisible: boolean;
}) {
  switch (box.visibility) {
    case Visibility.ALWAYS:
      return true;
    case Visibility.NO_OVERFLOW:
      return isFitting;
    case Visibility.ANCHORS_VALID:
      return hasAnchor;
    default:
      return isAnchorVisible;
  }
}

/** Places the element by its anchor and keeps it placed; `refresh` runs after each layout. */
export function anchoredPin({ box, surface }: {
  box: AnchoredBox;
  surface: AnchoredSurface;
}) {
  const written = new Map<PlacedProperty, number>();
  let isHidden = false;

  function write({ property, value }: {
    property: PlacedProperty;
    value: number | null;
  }) {
    // Another place may leave a size to the content again
    const isLeft = value === null;
    if (isLeft) {
      const wasWritten = written.delete(property);
      if (wasWritten) {
        surface.clear(property);
      }

      return;
    }

    const isUnchanged = written.get(property) === value;
    if (isUnchanged) {
      return;
    }

    written.set(property, value);
    surface.write({
      property,
      value
    });
  }

  function refresh() {
    const { desired, margin } = surface.measure();
    const place = placeBox({
      box,
      surroundings: {
        container: surface.container(box.isFixed),
        desired,
        anchorOf: name => surface.anchor(name)?.rectangle ?? null
      }
    });
    if (place === null) {
      return;
    }

    const { horizontal, vertical } = place;
    for (const [property, value] of [
      [PlacedProperty.MIN_WIDTH, horizontal.min],
      [PlacedProperty.MAX_WIDTH, horizontal.max],
      [PlacedProperty.MIN_HEIGHT, vertical.min],
      [PlacedProperty.MAX_HEIGHT, vertical.max],
      [PlacedProperty.WIDTH, horizontal.size],
      [PlacedProperty.HEIGHT, vertical.size],
      // The canvas adds the element's own margins to where it puts it
      [PlacedProperty.LEFT, horizontal.position - margin.left],
      [PlacedProperty.TOP, vertical.position - margin.top]
    ] as const) {
      write({
        property,
        value
      });
    }

    const anchor = surface.anchor(box.values.get("position-anchor") ?? "");
    const shouldHide = !isShown({
      box,
      isFitting: place.isFitting,
      hasAnchor: anchor !== null,
      isAnchorVisible: anchor?.isVisible ?? true
    });
    const isChanged = shouldHide !== isHidden;
    if (isChanged) {
      isHidden = shouldHide;
      surface.setHidden(isHidden);
    }
  }

  const stopAnchors = surface.onAnchorsMoved(refresh);
  refresh();
  return {
    refresh,
    release() {
      stopAnchors();
      for (const property of written.keys()) {
        surface.clear(property);
      }

      if (isHidden) {
        surface.setHidden(false);
      }

      written.clear();
      surface.release();
    }
  } satisfies StickyPin;
}
