import type { Vector } from "#src/renderer/host/animation/keyframes.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { isRecord, read, write } from "#src/renderer/host/values/reflect.js";
import type { FieldAccess, MotionControl, MotionState } from "./motion-types.ts";
import { isMotionControl, isVector } from "./motion-types.ts";
import { PoseField } from "#src/renderer/host/animation/keyframes.js";

const DASH_ARRAY_PROPERTY = "strokeDashArray";

/** A copy of a vector. */
export function copyVector(vector: Vector) {
  return {
    x: vector.x,
    y: vector.y,
    z: vector.z
  };
}

/** The value as a number, if it is one. */
export function numberOf(value: NativeValue) {
  return typeof value === "number" ? value : undefined;
}

function numberAccess(property: string) {
  return {
    read: control => numberOf(read(control, property)),
    write({ target, value }) {
      const isNumber = typeof value === "number";
      if (isNumber) {
        write(target.control, property, value);
      }
    }
  } satisfies FieldAccess;
}

function vectorAccess(property: string) {
  return {
    read(control) {
      const value = read(control, property);
      return isVector(value) ? copyVector(value) : undefined;
    },
    write({ target, value }) {
      const isVectorValue = typeof value === "object";
      if (isVectorValue) {
        write(target.control, property, copyVector(value));
      }
    }
  } satisfies FieldAccess;
}

export const SIDES = ["left", "top", "right", "bottom"] as const;

/** A side of a box. */
export type Side = typeof SIDES[number];

// A Thickness (Margin, Padding, BorderThickness) holds the four sides; a field is one of them.
function sideAccess({ property, side }: {
  property: string;
  side: Side;
}) {
  return {
    read: control => numberOf(read(read(control, property), side)),
    write({ target, value }) {
      const current = read(target.control, property);
      const isWritable = isRecord(current) && typeof value === "number";
      if (!isWritable) {
        return;
      }

      write(target.control, property, Object.fromEntries(SIDES.map(key => [key, key === side ? value : current[key]])));
    }
  } satisfies FieldAccess;
}

// A stroke's dashes are in multiples of its thickness in WinUI, pixels in CSS.
/** The stroke thickness of a shape. */
export function strokeThicknessOf(control: MotionControl) {
  const thickness = numberOf(read(control, "strokeThickness"));
  const isMeasurable = thickness !== undefined && thickness > 0;
  return isMeasurable ? thickness : undefined;
}

const NO_DASH = {
  x: 0,
  y: 0,
  z: 0
};

const dashAccess = {
  read: control => strokeThicknessOf(control) === undefined ? undefined : NO_DASH,
  write({ target, value }) {
    const thickness = strokeThicknessOf(target.control);
    const isDash = typeof value === "object" && thickness !== undefined;
    if (!isDash) {
      return;
    }

    const isSolid = value.x === 0 && value.y === 0;
    const dashes = isSolid ? null : target.createDashes([value.x / thickness, value.y / thickness]);
    write(target.control, DASH_ARRAY_PROPERTY, dashes);
  }
} satisfies FieldAccess;

const dashOffsetAccess = {
  read(control) {
    const thickness = strokeThicknessOf(control);
    const offset = numberOf(read(control, "strokeDashOffset"));
    const isMeasurable = thickness !== undefined && offset !== undefined;
    return isMeasurable ? offset * thickness : undefined;
  },
  write({ target, value }) {
    const thickness = strokeThicknessOf(target.control);
    const isOffset = typeof value === "number" && thickness !== undefined;
    if (isOffset) {
      write(target.control, "strokeDashOffset", value / thickness);
    }
  }
} satisfies FieldAccess;

// A blur is drawn by the effects (winui-svelte/element-effects), not read from the control: it starts at none.
const blurAccess = {
  read: () => 0,
  write({ target, value }) {
    const isRadius = typeof value === "number";
    if (isRadius) {
      target.setBlur({
        control: target.control,
        radius: value > 0 ? value : null
      });
    }
  }
} satisfies FieldAccess;

/** The text with its first letter in upper case. */
export function capitalized(word: string) {
  return `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`;
}

// The pose fields of a Thickness, by the CSS prefix of their names.
function sideAccesses({ property, prefix }: {
  property: string;
  prefix: string;
}) {
  return SIDES.map(side => [`${prefix}${capitalized(side)}`, sideAccess({
    property,
    side
  })] satisfies [string, FieldAccess]);
}

// A field with no entry (the origin) is not written to the control itself.
export const fieldAccesses = new Map<string, FieldAccess>([
  [PoseField.OPACITY, numberAccess("opacity")],
  [PoseField.TRANSLATION, vectorAccess("translation")],
  [PoseField.SCALE, vectorAccess("scale")],
  [PoseField.ROTATION, numberAccess("rotation")],
  [PoseField.WIDTH, numberAccess("width")],
  [PoseField.HEIGHT, numberAccess("height")],
  [PoseField.STROKE_DASH, dashAccess],
  [PoseField.STROKE_DASH_OFFSET, dashOffsetAccess],
  [PoseField.BLUR, blurAccess],
  ...sideAccesses({
    property: "margin",
    prefix: "margin"
  }),
  ...sideAccesses({
    property: "padding",
    prefix: "padding"
  }),
  ...sideAccesses({
    property: "borderThickness",
    prefix: "border"
  })
]);

/** The control a motion state animates. */
export function controlOf(state: MotionState) {
  const control = state.node.native.control;
  return isMotionControl(control) ? control : null;
}
