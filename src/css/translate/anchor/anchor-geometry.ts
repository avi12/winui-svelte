// Where an element anchored to a canvas goes along one axis, as CSS places an
// absolute box: the far edge is measured from the parent's far edge.

/** One axis of an anchored element, in px; `desiredSize` includes the margins. */
export interface AnchorAxis {
  readonly near: number | null;
  readonly far: number | null;
  readonly hasSize: boolean;
  readonly parentSize: number;
  readonly desiredSize: number;
  /** Both margins of the axis together. */
  readonly margin: number;
  /** Whether the near and the far margin are `auto`: between two edges they share the room that is left. */
  readonly isNearAuto?: boolean;
  readonly isFarAuto?: boolean;
}

const BOTH_MARGINS = 2;

// How far from the near edge the auto margins of a sized element push it, none when there is no room left.
function autoMargin({ room, isNearAuto, isFarAuto }: {
  room: number;
  isNearAuto: boolean;
  isFarAuto: boolean;
}) {
  const isPushed = isNearAuto && room > 0;
  if (!isPushed) {
    return 0;
  }

  return isFarAuto ? room / BOTH_MARGINS : room;
}

/**
 * What the anchor writes on an axis: nothing without a far edge (a style holds
 * the near one), a stretched size between two edges, else the position, where
 * the near edge wins over the far one.
 */
export function anchorAxis({ near, far, hasSize, parentSize, desiredSize, margin, isNearAuto = false, isFarAuto = false }: AnchorAxis) {
  if (far === null) {
    return {
      position: null,
      size: null
    };
  }

  if (near === null) {
    return {
      position: parentSize - far - desiredSize,
      size: null
    };
  }

  return {
    position: near + (hasSize ? autoMargin({
      room: parentSize - near - far - desiredSize,
      isNearAuto,
      isFarAuto
    }) : 0),
    size: hasSize ? null : Math.max(0, parentSize - near - far - margin)
  };
}
