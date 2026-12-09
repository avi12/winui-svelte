// A transition's `css(t, u)` is CSS text, and Web Animations takes it as
// keyframes: objects of declarations in camelCase (`opacity`, `transform`,
// `translate`, `scale`, `rotate`, `height`, `paddingTop`...). WinUI changes an
// element by the properties of a pose (Opacity, Translation, Scale, Rotation,
// the size, the margin, padding and border of each side, the stroke's dashes),
// so a keyframe is read into a pose of those, with the CSS value parsers the
// stylesheets use.

export const MAX_AXES = 3;

/** A WinUI Vector3, as the bindings pass it. */
export interface Vector {
  x: number;
  y: number;
  z: number;
}

/** The properties of an element that WinUI animates, as the bindings name them. */
export const PoseField = {
  OPACITY: "opacity",
  TRANSLATION: "translation",
  SCALE: "scale",
  ROTATION: "rotation",
  ORIGIN: "origin",
  WIDTH: "width",
  HEIGHT: "height",
  MARGIN_LEFT: "marginLeft",
  MARGIN_TOP: "marginTop",
  MARGIN_RIGHT: "marginRight",
  MARGIN_BOTTOM: "marginBottom",
  PADDING_LEFT: "paddingLeft",
  PADDING_TOP: "paddingTop",
  PADDING_RIGHT: "paddingRight",
  PADDING_BOTTOM: "paddingBottom",
  BORDER_LEFT: "borderLeft",
  BORDER_TOP: "borderTop",
  BORDER_RIGHT: "borderRight",
  BORDER_BOTTOM: "borderBottom",
  STROKE_DASH: "strokeDash",
  STROKE_DASH_OFFSET: "strokeDashOffset",
  BLUR: "blur"
} as const;

/** A name in `PoseField`. */
export type PoseField = typeof PoseField[keyof typeof PoseField];

/** What a field holds: a number, or a vector for the fields that have an x and a y. */
export type PoseValue = number | Vector;

/**
 * The values of the fields a keyframe sets: opacity from 0 to 1, translation
 * and sizes in pixels, scale as factors, rotation in degrees, the origin of
 * scale and rotation as fractions of the size, the dashes as lengths in pixels,
 * the blur as a standard deviation in pixels.
 */
export type Pose = Partial<Record<PoseField, PoseValue>>;

/** A Web Animations keyframe: CSS declarations by camelCase property. */
export type Keyframe = Record<string, string | number | null | undefined>;

/**
 * The sum of two vectors.
 *
 * @param options - The two vectors.
 * @returns Their sum, axis by axis.
 */
export function addVectors({ first, second }: {
  first: Vector;
  second: Vector;
}) {
  return {
    x: first.x + second.x,
    y: first.y + second.y,
    z: first.z + second.z
  };
}

/**
 * The product of two vectors.
 *
 * @param options - The two vectors.
 * @returns Their product, axis by axis.
 */
export function multiplyVectors({ first, second }: {
  first: Vector;
  second: Vector;
}) {
  return {
    x: first.x * second.x,
    y: first.y * second.y,
    z: first.z * second.z
  };
}

// Transforms compose in order; WinUI applies scale, then rotation, then
// translation about the center, which is what CSS's `translate scale rotate`
// does for the functions Svelte writes. Any other field takes the newest.
function combine({ field, previous, value }: {
  field: PoseField;
  previous: PoseValue | undefined;
  value: PoseValue;
}) {
  const isNumbers = typeof previous === "number" && typeof value === "number";
  if (isNumbers) {
    return field === PoseField.ROTATION ? previous + value : value;
  }

  const isVectors = typeof previous === "object" && typeof value === "object";
  if (!isVectors) {
    return value;
  }

  const isTranslation = field === PoseField.TRANSLATION;
  if (isTranslation) {
    return addVectors({
      first: previous,
      second: value
    });
  }

  return field === PoseField.SCALE ? multiplyVectors({
    first: previous,
    second: value
  }) : value;
}

/** Applies one pose on top of another. */
export function compose({ pose, next }: {
  pose: Pose;
  next: Pose;
}) {
  for (const field of Object.values(PoseField)) {
    const value = next[field];
    const isSet = value !== undefined;
    if (isSet) {
      pose[field] = combine({
        field,
        previous: pose[field],
        value
      });
    }
  }
}
