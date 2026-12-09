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
}

/**
 * What the anchor writes on an axis: nothing without a far edge (a style holds
 * the near one), a stretched size between two edges, else the position, where
 * the near edge wins over the far one.
 */
export function anchorAxis({ near, far, hasSize, parentSize, desiredSize, margin }: AnchorAxis) {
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
    position: near,
    size: hasSize ? null : Math.max(0, parentSize - near - far - margin)
  };
}
