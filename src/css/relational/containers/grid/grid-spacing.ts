import type { Distribution } from "#src/css/relational/containers/container-alignment.js";
import type { Placement } from "#src/css/translate/layout/grid/grid-lines.js";

/** One axis of a grid: its tracks, and where each child is along it. */
export interface GridAxis {
  readonly sizes: readonly string[];
  readonly places: readonly (Placement & {
    readonly start: number;
  })[];
}

const SHARE = /(?:^|[\s,(])\d*\.?\d+fr(?:$|[\s,)])/iu;
const AUTO = "auto";
const PAIR = 2;

/** Whether the tracks take all the room there is, which leaves none to distribute. */
export function isFilled(sizes: readonly string[]) {
  return sizes.some(size => SHARE.test(size));
}

/**
 * An axis with the free space around and between its tracks given to tracks of
 * its own, as `justify-content` and `align-content` ask, and each child moved
 * past them. A grid that lists no track has the one its content makes.
 */
export function spaced({ axis, distribution }: {
  axis: GridAxis;
  distribution: Distribution;
}) {
  const { leading, between, trailing } = distribution;
  const listed = axis.sizes.length === 0 ? [AUTO] : axis.sizes;
  const step = between === null ? 1 : PAIR;
  const first = leading === null ? 0 : 1;
  return {
    sizes: [
      ...leading === null ? [] : [leading],
      ...listed.flatMap((size, i) => {
        const isSeparated = i > 0 && between !== null;
        return isSeparated ? [between, size] : [size];
      }),
      ...trailing === null ? [] : [trailing]
    ],
    places: axis.places.map(({ start, span }) => ({
      start: first + (start - 1) * step + 1,
      span: (span - 1) * step + 1
    }))
  } satisfies GridAxis;
}
