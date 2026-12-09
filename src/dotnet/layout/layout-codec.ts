import type { LayoutSize, VirtualLayout } from "./layout-types.ts";

// The text the C# host's layouts speak (dotnet-host/controls).

const FIELD_SEPARATOR = ",";
const ITEM_SEPARATOR = ";";

/** The numbers of a comma separated field list. */
function readNumbers(text: string) {
  return text.split(FIELD_SEPARATOR).map(Number);
}

/** A "width,height" text as a size. */
export function readSize(text: string) {
  const [width = 0, height = 0] = readNumbers(text);
  return {
    width,
    height
  };
}

/** A size as "width,height". */
export function writeSize({ width, height }: LayoutSize) {
  return [width, height].join(FIELD_SEPARATOR);
}

/** Answers one measure request of the host with the layout's geometry. */
export function runVirtualLayout({ layout, request }: {
  readonly layout: VirtualLayout;
  readonly request: string;
}) {
  const [count = 0, width = 0, height = 0, x = 0, y = 0, visibleWidth = 0, visibleHeight = 0] = readNumbers(request);
  const { extent, items } = layout({
    count,
    available: {
      width,
      height
    },
    visible: {
      x,
      y,
      width: visibleWidth,
      height: visibleHeight
    }
  });
  const shown = items.map(item => [item.index, item.x, item.y, item.width, item.height].join(FIELD_SEPARATOR));
  return [writeSize(extent), ...shown].join(ITEM_SEPARATOR);
}
