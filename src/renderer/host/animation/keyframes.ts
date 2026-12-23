import type { Keyframe, Pose, PoseValue, Vector } from "./pose.ts";
import { propertyReaders } from "./keyframe-readers.ts";
import { compose, PoseField } from "./pose.ts";

export { addVectors, type Keyframe, multiplyVectors, type Pose, PoseField, type PoseValue, type Vector } from "./pose.ts";

// Reserved keys of a Web Animations keyframe, which are not CSS properties.
const RESERVED_KEYS = new Set(["offset", "easing", "composite"]);

// A declaration Svelte adds only to work around a browser, which WinUI needs not.
const IGNORED_PROPERTIES = new Set(["overflow", "minHeight", "minWidth"]);

// What dividing by the size of an element that has none gives (`animate:flip` of a row that is hidden): it is not CSS,
// and a browser drops the declaration without a word
const NOT_CSS = /\b(?:NaN|Infinity)\b/u;

/**
 * Reads a Web Animations keyframe into a pose of what WinUI animates.
 * `transform` (its `translate`, `scale` and `rotate` functions), `translate`,
 * `scale`, `rotate`, `transform-origin`, `opacity`, the size, the margin,
 * padding and border width of each side, the stroke's dashes and `filter: blur()`
 * are read; any other property, and a value that cannot be read, is named in
 * `unsupported`.
 *
 * @param keyframe - One keyframe, as Svelte or Element.animate() gives it.
 * @returns The pose, and the unsupported property names.
 */
export function readKeyframe(keyframe: Keyframe) {
  const pose: Pose = {};
  const unsupported: string[] = [];
  for (const [property, value] of Object.entries(keyframe)) {
    const isSkipped = RESERVED_KEYS.has(property) || IGNORED_PROPERTIES.has(property) || value == null || NOT_CSS.test(String(value));
    if (isSkipped) {
      continue;
    }

    const next = propertyReaders.get(property)?.(String(value));
    const isUnreadable = next == null;
    if (isUnreadable) {
      unsupported.push(property);
      continue;
    }

    compose({
      pose,
      next
    });
  }

  return {
    pose,
    unsupported
  };
}

/**
 * The fields some pose sets.
 *
 * @param poses - The poses of an animation's keyframes.
 * @returns The fields to animate.
 */
export function touchedFields(poses: Pose[]) {
  const fields = new Set<PoseField>();
  for (const pose of poses) {
    for (const field of Object.values(PoseField)) {
      const isSet = pose[field] !== undefined;
      if (isSet) {
        fields.add(field);
      }
    }
  }

  return fields;
}

function lerp({ from, to, fraction }: {
  from: number;
  to: number;
  fraction: number;
}) {
  return from + (to - from) * fraction;
}

function lerpVector({ from, to, fraction }: {
  from: Vector;
  to: Vector;
  fraction: number;
}) {
  return {
    x: lerp({
      from: from.x,
      to: to.x,
      fraction
    }),
    y: lerp({
      from: from.y,
      to: to.y,
      fraction
    }),
    z: lerp({
      from: from.z,
      to: to.z,
      fraction
    })
  };
}

// A field one of the two keyframes lacks holds the value of the other.
function between({ from, to, fraction }: {
  from: PoseValue | undefined;
  to: PoseValue | undefined;
  fraction: number;
}) {
  const isNumbers = typeof from === "number" && typeof to === "number";
  if (isNumbers) {
    return lerp({
      from,
      to,
      fraction
    });
  }

  const isVectors = typeof from === "object" && typeof to === "object";
  return isVectors ? lerpVector({
    from,
    to,
    fraction
  }) : to ?? from;
}

function blend({ from, to, fraction }: {
  from: Pose;
  to: Pose;
  fraction: number;
}) {
  const pose: Pose = {};
  for (const field of Object.values(PoseField)) {
    const value = between({
      from: from[field],
      to: to[field],
      fraction
    });
    const isKnown = value !== undefined;
    if (isKnown) {
      pose[field] = value;
    }
  }

  return pose;
}

/**
 * The pose part-way through evenly spaced keyframes, as Web Animations places
 * keyframes with no offset, interpolated linearly (Svelte bakes its easing
 * into the keyframes it samples).
 *
 * @param options - The keyframes' poses, and how far through them: 0 is the first, 1 the last.
 * @returns The interpolated pose.
 */
export function poseAt({ poses, progress }: {
  poses: Pose[];
  progress: number;
}) {
  const lastIndex = poses.length - 1;
  const isEmpty = lastIndex < 0;
  if (isEmpty) {
    return {};
  }

  const position = Math.min(Math.max(progress, 0), 1) * lastIndex;
  const iFrom = Math.min(Math.floor(position), lastIndex);
  return blend({
    from: poses[iFrom] ?? {},
    to: poses[Math.min(iFrom + 1, lastIndex)] ?? {},
    fraction: position - iFrom
  });
}
