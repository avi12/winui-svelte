import { DerivedMap } from "#src/runtime/derived-map.js";
import { type OffsetGeometry, offsetPose, type OffsetStyle, parentOf, readGeometry } from "./offset-placement.ts";
import { tracksAlong } from "./motion-tracks.ts";
import { OffsetMember } from "./offset-members.ts";
import { OFFSET_DISTANCE_MEMBER } from "#src/css/translate/animation/tracks/track-values.js";
import { type GroupInput, OUTPUT_WRITE, type PropertyGroup, type WriteContext } from "#src/css/translate/engine/property-kit.js";
import { animatedProperties } from "#src/css/translate/transform/animated-transform.js";
import { provideMotionPath } from "#src/css/translate/transform/motion-provider.js";
import { aboutPoint, IDENTITY, matrixStruct, multiplied, rotationMatrix, translationMatrix } from "#src/css/translate/transform/solid/matrix.js";
import { parseSized } from "#src/css/translate/transform/solid/solid-steps.js";
import { parseTransformOrigin } from "#src/css/translate/transform/transform-origin-properties.js";
import { DEFAULT_ORIGIN } from "#src/css/translate/transform/transform-origin.js";
import { parseDegrees } from "#src/css/parse/math/angles.js";
import { Reader } from "#src/css/parse/syntax/reader.js";

// `offset-path` in a window: the element's TransformMatrix puts it on the path,
// again whenever the layout moves it or the box the path is laid in; while an
// animation runs its `offset-distance`, a Storyboard does.

const NONE = "none";
const AUTO = "auto";
const REVERSE = "reverse";
const NORMAL = "normal";
const REVERSE_DEGREES = 180;
const PATH_TARGET = "motion-path";
const TRANSFORM = "transform";
const TRANSFORM_ORIGIN = "transform-origin";
const Z_AXIS = {
  x: 0,
  y: 0,
  z: 1
};
// What only the build leaves: a style attribute's own path was never read
const ROUTE = /^(?:none|(?:open|closed|ray) .*)$/su;

/** The members of this group. */
export const OFFSET_MEMBERS: readonly string[] = Object.values(OffsetMember);

// What was lowered, by the text the write carries.
const styles = new DerivedMap<string, OffsetStyle>();

function valueOf({ input, member, initial }: {
  input: GroupInput;
  member: string;
  initial: string;
}) {
  return input.computed.get(member)?.value.trim() ?? initial;
}

function distanceOf(input: GroupInput) {
  const text = valueOf({
    input,
    member: OffsetMember.DISTANCE,
    initial: "0"
  });
  return parseSized(text) ?? input.reading(OffsetMember.DISTANCE).expected("a length in px or a percentage of the path");
}

// `auto`, `reverse`, an angle, or one of the first two and an angle.
function rotateOf(input: GroupInput) {
  const words = valueOf({
    input,
    member: OffsetMember.ROTATE,
    initial: AUTO
  }).toLowerCase().split(/\s+/u);
  const way = words.find(word => word === AUTO || word === REVERSE);
  const angles = words.filter(word => word !== way);
  const degrees = angles.length === 0 ? 0 : parseDegrees(angles[0] ?? "");
  const isReadable = degrees !== null && angles.length <= 1;
  return isReadable ? {
    isAuto: way !== undefined,
    degrees: degrees + (way === REVERSE ? REVERSE_DEGREES : 0)
  } : input.reading(OffsetMember.ROTATE).expected("auto, reverse, an angle in deg, or auto or reverse and an angle");
}

// `auto` is the element's transform-origin.
function anchorOf(input: GroupInput) {
  const anchor = valueOf({
    input,
    member: OffsetMember.ANCHOR,
    initial: AUTO
  });
  const isWritten = anchor !== AUTO;
  if (isWritten) {
    return anchor;
  }

  const origin = input.computed.get(TRANSFORM_ORIGIN);
  return origin === undefined ? DEFAULT_ORIGIN : parseTransformOrigin(new Reader(origin, input.options)) ?? DEFAULT_ORIGIN;
}

function styleOf(input: GroupInput) {
  const route = valueOf({
    input,
    member: OffsetMember.PATH,
    initial: NONE
  });
  const isRead = ROUTE.test(route);
  if (!isRead) {
    return input.reading(OffsetMember.PATH).error(`${OffsetMember.PATH} is read from a component's <style> block, where the build works the path out; a style attribute alone cannot`);
  }

  const distance = distanceOf(input);
  const rotate = rotateOf(input);
  const isLaid = route !== NONE && distance !== null && rotate !== null;
  return isLaid ? {
    route,
    distance,
    rotate,
    anchor: anchorOf(input),
    position: valueOf({
      input,
      member: OffsetMember.POSITION,
      initial: NORMAL
    })
  } satisfies OffsetStyle : null;
}

function textOf(input: GroupInput) {
  const style = styleOf(input);
  const isStill = style === null;
  if (isStill) {
    return null;
  }

  const text = JSON.stringify(style);
  styles.set(text, style);
  return text;
}

function lower(input: GroupInput) {
  const value = textOf(input);
  const transform = valueOf({
    input,
    member: TRANSFORM,
    initial: NONE
  });
  const isTransformed = value !== null && transform.toLowerCase() !== NONE;
  if (isTransformed) {
    const reader = [...input.readers.values()][0];
    reader?.error(`${OffsetMember.PATH} and ${TRANSFORM} are one matrix of the element in WinUI; write the ${TRANSFORM} on an element inside this one`);
    return [];
  }

  // The animation puts it where the path is
  const isAnimated = animatedProperties(input).has(OFFSET_DISTANCE_MEMBER);
  return value === null || isAnimated ? [] : [{
    kind: OUTPUT_WRITE,
    target: PATH_TARGET,
    value
  } as const];
}

function matrixAt({ style, geometry }: {
  style: OffsetStyle;
  geometry: OffsetGeometry;
}) {
  const { x, y, degrees, anchor } = offsetPose({
    style,
    geometry
  });
  return multiplied({
    first: aboutPoint({
      inner: rotationMatrix({
        axis: Z_AXIS,
        degrees
      }),
      point: anchor
    }),
    second: translationMatrix({
      x,
      y,
      z: 0
    })
  });
}

// Keeps the element on its path while the layout moves it, its box or the box around it.
function follow(context: WriteContext) {
  const { native, control, value } = context;
  const style = styles.get(value);
  const isUnknown = style === undefined;
  if (isUnknown) {
    return null;
  }

  let parent = parentOf(context);
  let placed = "";
  let pending: ReturnType<typeof setTimeout> | null = null;

  function place() {
    pending = null;
    const geometry = readGeometry({
      context,
      parent
    });
    const text = JSON.stringify(geometry);
    const isInPlace = text === placed;
    if (isInPlace || style === undefined) {
      return;
    }

    placed = text;
    native.assign(control, {
      transformMatrix: matrixStruct(
        matrixAt({
          style,
          geometry
        })
      )
    });
  }

  place();
  const unsubscribers = [
    native.subscribe(control, "Loaded", () => {
      parent = parentOf(context);
      place();
    }),
    // A matrix set inside the layout pass would hide the animations started after it, as a CenterPoint does
    native.subscribe(control, "LayoutUpdated", () => {
      pending ??= setTimeout(place);
    })
  ];
  return () => {
    for (const unsubscribe of unsubscribers) {
      unsubscribe?.();
    }

    clearTimeout(pending ?? undefined);
    native.assign(control, { transformMatrix: matrixStruct(IDENTITY) });
  };
}

/** The group of the motion path properties, whose paths the build has read. */
export function offsetGroups() {
  provideMotionPath({
    pathOf: textOf,
    tracksAlong({ context, path, ...rest }) {
      const style = styles.get(path);
      return style === undefined ? rest.tracks : tracksAlong({
        style,
        geometry: readGeometry({
          context,
          parent: parentOf(context)
        }),
        ...rest
      });
    },
    restingAlong({ context, path }) {
      const style = styles.get(path);
      const isUnknown = style === undefined;
      if (isUnknown) {
        return [];
      }

      const { x, y, degrees } = offsetPose({
        style,
        geometry: readGeometry({
          context,
          parent: parentOf(context)
        })
      });
      return [["TranslateX", x], ["TranslateY", y], ["Rotation", degrees]];
    },
    anchorOf: path => styles.get(path)?.anchor ?? DEFAULT_ORIGIN
  });
  return [{
    members: OFFSET_MEMBERS,
    lower,
    writes: {
      [PATH_TARGET]: follow
    }
  }] satisfies PropertyGroup[];
}
