import { type GroupInput, OUTPUT_WRITE, type PropertyGroup, setter } from "#src/css/translate/engine/property-kit.js";
import { ObjectFit } from "#src/css/parse/paint/object-placement.js";
import { PLACE } from "#src/css/parse/paint/clip/clip-length.js";
import type { Length, Place } from "#src/css/parse/paint/clip/clip-length.js";
import { CENTER, positionOf } from "#src/css/parse/paint/clip/position.js";
import { parseLength } from "#src/css/parse/math/values.js";
import { z } from "zod";

// `object-fit` and `object-position`: the Stretch of an image and where in its
// box it is. WinUI keeps the start of an image larger than its box and has no
// word for the rest, so the window places it from the size of the image file.

const FIT = "object-fit";
const POSITION = "object-position";
const PLACEMENT_TARGET = "object-placement";
const IMAGE = "image";
const FULL = 100;
const STRETCHES = new Map<string, string>([
  [ObjectFit.FILL, "Fill"],
  [ObjectFit.CONTAIN, "Uniform"],
  [ObjectFit.COVER, "UniformToFill"],
  [ObjectFit.NONE, "None"],
  [ObjectFit.SCALE_DOWN, "Uniform"]
]);
const AXES = [
  {
    axis: "x",
    member: "justify-self",
    property: "HorizontalAlignment",
    start: "Left",
    end: "Right"
  },
  {
    axis: "y",
    member: "align-self",
    property: "VerticalAlignment",
    start: "Top",
    end: "Bottom"
  }
] as const;

const PLACEMENT = z.object({
  fit: z.enum(ObjectFit),
  position: PLACE,
  /** The size CSS gives the element in px; null where it gives none */
  width: z.number().nullable(),
  height: z.number().nullable()
});

/** How an image is sized and placed in its box. */
export type ObjectPlacement = z.infer<typeof PLACEMENT>;

/** What a window does to an image: the seam of the write handler, so it runs under `node --test`. */
export interface ObjectHost {
  /** Sizes and places the image in its box now, and as the image or the box changes; returns what undoes it. */
  place(input: {
    control: object;
    placement: ObjectPlacement;
  }): () => void;
}

/** The members the object group is lowered from. */
export const OBJECT_MEMBERS = [FIT, POSITION];

function fitOf(input: GroupInput) {
  const reader = input.readers.get(FIT);
  // An Image with no object-fit is WinUI's own, which contains
  const isUnset = reader === undefined;
  if (isUnset) {
    return ObjectFit.CONTAIN;
  }

  const word = reader.single()?.toLowerCase();
  const isMissing = word === undefined;
  if (isMissing) {
    return null;
  }

  const fit = Object.values(ObjectFit).find(value => value === word);
  return fit ?? reader.expectedToken({
    what: `one of ${Object.values(ObjectFit).join(", ")}`,
    token: word
  });
}

function placeOf(input: GroupInput) {
  const reader = input.readers.get(POSITION);
  const isUnset = reader === undefined;
  if (isUnset) {
    return CENTER;
  }

  return positionOf(reader.words) ?? reader.expected("a position: sides, percentages or lengths in px, or a side with a distance from it");
}

function sizeOf({ input, property }: {
  input: GroupInput;
  property: "width" | "height";
}) {
  return parseLength(input.computed.get(property)?.value.trim() ?? "");
}

function alignmentOf({ length, start, end }: {
  length: Length;
  start: string;
  end: string;
}) {
  const isAtSide = length.pixels === 0 && (length.percent === 0 || length.percent === FULL);
  if (!isAtSide) {
    return "Center";
  }

  return length.percent === 0 ? start : end;
}

// An image with no size of its own is laid out in all the room it has, and its alignment is where it is drawn there.
function alignments({ input, position }: {
  input: GroupInput;
  position: Place;
}) {
  return AXES
    .filter(({ member }) => !input.computed.has(member))
    .map(({ axis, property, start, end }) => setter({
      property,
      value: alignmentOf({
        length: position[axis],
        start,
        end
      })
    }));
}

function lowerObject(input: GroupInput) {
  const [fit, position] = [fitOf(input), placeOf(input)];
  const isRefused = fit === null || position === null;
  if (isRefused) {
    return [];
  }

  const { elementType } = input.options;
  const stretch = input.readers.has(FIT) ? [setter({
    property: "Stretch",
    value: STRETCHES.get(fit) ?? ""
  })] : [];
  const isImage = elementType === null || elementType === IMAGE;
  const positionReader = input.readers.get(POSITION);
  if (!isImage) {
    positionReader?.error(`${POSITION}: only an <image> has one (${elementType} places its content itself)`);
    return stretch;
  }

  const isWhole = fit === ObjectFit.FILL;
  if (isWhole) {
    return stretch;
  }

  const [width, height] = [
    sizeOf({
      input,
      property: "width"
    }),
    sizeOf({
      input,
      property: "height"
    })
  ];
  // Alone, an image that fits its box is in the middle of it already; a larger one is not
  const isCentered = fit === ObjectFit.CONTAIN || fit === ObjectFit.SCALE_DOWN;
  const isAligned = width !== null && height !== null || isCentered && positionReader === undefined;
  return [
    ...stretch,
    ...isAligned ? [] : alignments({
      input,
      position
    }),
    {
      kind: OUTPUT_WRITE,
      target: PLACEMENT_TARGET,
      value: JSON.stringify({
        fit,
        position,
        width,
        height
      } satisfies ObjectPlacement)
    } as const
  ];
}

/**
 * The property group of `object-fit` and `object-position`. `host` is what
 * places an image: the window's is `winui-svelte/css/object-fit`'s; the build
 * needs none.
 */
export function objectGroups(host?: ObjectHost) {
  return [{
    members: OBJECT_MEMBERS,
    property: "Stretch",
    // Where align-self or justify-self is written too, it is the one that aligns
    isFallback: true,
    lower: lowerObject,
    writes: {
      [PLACEMENT_TARGET]: ({ control, value }) => host?.place({
        control,
        placement: PLACEMENT.parse(JSON.parse(value))
      }) ?? null
    }
  }] satisfies PropertyGroup[];
}
