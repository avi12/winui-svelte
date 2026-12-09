import type { PanelLayout, VirtualLayout } from "winui-svelte/dotnet/layout";

const STEP = 20;
const ROW_HEIGHT = 25;
const ROW_WIDTH = 100;

/** Each child one step right and down of the one before. */
export const diagonal: PanelLayout = {
  measure({ children }) {
    for (const child of children) {
      child.measure({
        width: Infinity,
        height: Infinity
      });
    }

    return {
      width: 200,
      height: 100
    };
  },
  arrange({ children }) {
    const places = children.map((child, i) => ({
      x: i * STEP,
      y: i * STEP,
      ...child.desiredSize()
    }));
    for (const [i, child] of children.entries()) {
      const place = places[i];
      if (place) {
        child.arrange(place);
      }
    }

    globalThis.reportToTest?.({
      kind: "arranged",
      places: places.map(({ x, y, width, height }) => [x, y, width, height])
    });
  }
};

/** A column of fixed rows that makes only the visible ones. */
export function rows({ count, visible }: Parameters<VirtualLayout>[0]) {
  const first = Math.max(0, Math.floor(visible.y / ROW_HEIGHT));
  const end = Math.min(count, Math.ceil((visible.y + visible.height) / ROW_HEIGHT));
  const items = Array.from({ length: Math.max(0, end - first) }, (_, i) => ({
    index: first + i,
    x: 0,
    y: (first + i) * ROW_HEIGHT,
    width: ROW_WIDTH,
    height: ROW_HEIGHT
  }));
  globalThis.reportToTest?.({
    kind: "virtual",
    count,
    made: items.length
  });
  return {
    extent: {
      width: ROW_WIDTH,
      height: count * ROW_HEIGHT
    },
    items
  };
}
