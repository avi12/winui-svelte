import { placeAlong, resolvedPlace, type RouteDistance } from "./route.ts";
import { readMember } from "#src/css/runtime/native-members.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import type { WriteContext } from "#src/css/translate/engine/property-kit.js";
import { resolveTransformOrigin } from "#src/css/translate/transform/transform-origin.js";

// Where `offset-path` puts an element: its anchor on a point of the path, which
// is laid in the box of the element around, turned to the way the path runs.

/** The motion path of an element, as its group lowered it. */
export interface OffsetStyle {
  /** The path as route.ts walks it. */
  readonly route: string;
  readonly distance: RouteDistance;
  readonly rotate: {
    /** Whether the element turns with the path. */
    readonly isAuto: boolean;
    readonly degrees: number;
  };
  /** The point of the element on the path, as the `origin` write spells it. */
  readonly anchor: string;
  /** Where a path with no place of its own starts: the two coordinates of a place, `normal` (the middle) or `auto` (where the element is). */
  readonly position: string;
}

/** What the layout says of the element and the one around it. */
export interface OffsetGeometry {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly boxWidth: number;
  readonly boxHeight: number;
}

const AUTO = "auto";
const NORMAL = "normal";
const PARENT = "parent";

function measure(value: NativeValue) {
  return typeof value === "number" ? value : 0;
}

/** The element around a control, which its path is laid in. */
export function parentOf({ native, control }: Pick<WriteContext, "native" | "control">) {
  const parent = native.read({
    control,
    property: PARENT
  });
  return typeof parent === "object" && parent !== null ? parent : null;
}

/** Reads the layout of a control and of the element around it. */
export function readGeometry({ context: { native, control }, parent }: {
  context: Pick<WriteContext, "native" | "control">;
  parent: object | null;
}) {
  function read({ of, property }: {
    of: object;
    property: string;
  }) {
    return native.read({
      control: of,
      property
    });
  }

  const offset = read({
    of: control,
    property: "actualOffset"
  });
  return {
    width: measure(
             read({
      of: control,
      property: "actualWidth"
    })
           ),
    height: measure(
              read({
      of: control,
      property: "actualHeight"
    })
            ),
    left: measure(
            readMember({
      target: offset,
      key: "x"
    })
          ),
    top: measure(
           readMember({
      target: offset,
      key: "y"
    })
         ),
    boxWidth: parent === null ? 0 : measure(
                                      read({
      of: parent,
      property: "actualWidth"
    })
                                    ),
    boxHeight: parent === null ? 0 : measure(
                                       read({
      of: parent,
      property: "actualHeight"
    })
                                     )
  } satisfies OffsetGeometry;
}

function startOf({ position, geometry }: {
  position: string;
  geometry: OffsetGeometry;
}) {
  const { left, top, boxWidth: width, boxHeight: height } = geometry;
  const isOwn = position === AUTO;
  if (isOwn) {
    return {
      x: left,
      y: top
    };
  }

  const isMiddle = position === NORMAL;
  return isMiddle ? {
    x: width / 2,
    y: height / 2
  } : resolvedPlace({
    text: position,
    size: {
      width,
      height
    }
  });
}

/** The move and the turn (about the anchor) that put the element a distance along its path. */
export function offsetPose({ style, geometry, distance = style.distance }: {
  style: OffsetStyle;
  geometry: OffsetGeometry;
  distance?: RouteDistance;
}) {
  const { width, height, left, top, boxWidth, boxHeight } = geometry;
  const place = placeAlong({
    route: style.route,
    distance,
    box: {
      width: boxWidth,
      height: boxHeight,
      start: startOf({
        position: style.position,
        geometry
      }),
      halfElement: Math.max(width, height) / 2
    }
  });
  const anchor = resolveTransformOrigin({
    value: style.anchor,
    width,
    height
  }).absolute;
  const isStill = place === null;
  return isStill ? {
    x: 0,
    y: 0,
    degrees: 0,
    anchor
  } : {
    x: place.x - left - anchor.x,
    y: place.y - top - anchor.y,
    degrees: style.rotate.degrees + (style.rotate.isAuto ? place.degrees : 0),
    anchor
  };
}
