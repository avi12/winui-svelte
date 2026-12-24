import { GeometryBox } from "#src/css/parse/paint/clip/geometry-boxes.js";
import { objectBoxOf } from "#src/css/controls/object/element-cuts.js";
import { read } from "#src/renderer/host/values/reflect.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import type { ElementSize } from "./element-lifecycle.ts";

// The boxes of a WinUI element, as CSS names them: its border, padding and
// margin read off the control, since a class, a style or its own template may
// have set them.

const SIDES = ["left", "top", "right", "bottom"] as const;
const CORNER_SIDES = [
  ["topLeft", "left", "top"],
  ["topRight", "right", "top"],
  ["bottomRight", "right", "bottom"],
  ["bottomLeft", "left", "bottom"]
] as const;

type Sides = Record<(typeof SIDES)[number], number>;

/** A box of an element: where it is in the border box, its size and its corners. */
export interface BoxFrame extends ElementSize {
  readonly x: number;
  readonly y: number;
  readonly radii: readonly {
    readonly x: number;
    readonly y: number;
  }[];
}

function numberAt({ value, key }: {
  value: NativeValue;
  key: string;
}) {
  const found = read(value, key);
  return typeof found === "number" ? found : 0;
}

/** The four sides of a Thickness property of an element, each 0 where the element has no such property. */
export function sidesOf({ element, property }: {
  element: object;
  property: "borderThickness" | "padding" | "margin";
}) {
  const thickness = read(element, property);
  const [left = 0, top = 0, right = 0, bottom = 0] = SIDES.map(key => numberAt({
    value: thickness,
    key
  }));
  return {
    left,
    top,
    right,
    bottom
  } satisfies Sides;
}

// How far each side of the box is inside the border box; outside it for the margin box.
function insetsOf({ element, box }: {
  element: object;
  box: GeometryBox;
}) {
  const isMargin = box === GeometryBox.MARGIN;
  if (isMargin) {
    const margin = sidesOf({
      element,
      property: "margin"
    });
    return {
      left: -margin.left,
      top: -margin.top,
      right: -margin.right,
      bottom: -margin.bottom
    } satisfies Sides;
  }

  const border = sidesOf({
    element,
    property: "borderThickness"
  });
  const isPadding = box === GeometryBox.PADDING;
  if (isPadding) {
    return border;
  }

  const padding = sidesOf({
    element,
    property: "padding"
  });
  return {
    left: border.left + padding.left,
    top: border.top + padding.top,
    right: border.right + padding.right,
    bottom: border.bottom + padding.bottom
  } satisfies Sides;
}

/** The place, size and corners of a box of a laid-out element, from its top left; the border box when none is named. */
export function boxFrame({ element, box, size }: {
  element: object;
  box: GeometryBox | undefined;
  size: ElementSize;
}) {
  const insets = box === undefined ? {
    left: 0,
    top: 0,
    right: 0,
    bottom: 0
  } : insetsOf({
    element,
    box
  });
  const corners = read(element, "cornerRadius");
  // An image that reaches out of its box is laid out larger than it
  const border = objectBoxOf(element) ?? {
    x: 0,
    y: 0,
    ...size
  };
  return {
    x: border.x + insets.left,
    y: border.y + insets.top,
    width: Math.max(0, border.width - insets.left - insets.right),
    height: Math.max(0, border.height - insets.top - insets.bottom),
    radii: CORNER_SIDES.map(([key, across, down]) => {
      const radius = numberAt({
        value: corners,
        key
      });
      return {
        x: radius === 0 ? 0 : Math.max(0, radius - insets[across]),
        y: radius === 0 ? 0 : Math.max(0, radius - insets[down])
      };
    })
  } satisfies BoxFrame;
}
