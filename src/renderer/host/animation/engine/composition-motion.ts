import type { EffectTiming } from "#src/renderer/host/animation/animation-timing.js";
import { EasingCurveKind, isLinear, parseEasing } from "#src/css/translate/animation/easing.js";
import type { Pose, PoseValue } from "#src/renderer/host/animation/keyframes.js";
import { PoseField } from "#src/renderer/host/animation/keyframes.js";
import { timeSpanOf } from "#src/components/convert.js";
import { isRecord, read } from "#src/renderer/host/values/reflect.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import type { Compositor } from "#winui/microsoft/ui/composition/Compositor";
import { CompositionTarget } from "#winui/microsoft/ui/xaml/media/CompositionTarget";

// The UIElement properties the composition thread animates itself
// (UIElement.StartAnimation), by the pose field each one shows.
const COMPOSED_PROPERTIES = new Map<string, {
  readonly target: string;
  readonly isVector: boolean;
}>([
  [PoseField.OPACITY, {
    target: "Opacity",
    isVector: false
  }],
  [PoseField.TRANSLATION, {
    target: "Translation",
    isVector: true
  }],
  [PoseField.SCALE, {
    target: "Scale",
    isVector: true
  }],
  [PoseField.ROTATION, {
    target: "Rotation",
    isVector: false
  }]
]);

const NORMAL_DIRECTION = "normal";

interface Animatable {
  startAnimation(animation: NativeValue): void;
  stopAnimation(animation: NativeValue): void;
}

function isAnimatable(value: NativeValue): value is Animatable {
  return isRecord(value) && typeof read(value, "startAnimation") === "function" && typeof read(value, "stopAnimation") === "function";
}

/** What an animation of an element is, for the composition thread to run it. */
export interface ComposedMotion {
  readonly control: object;
  readonly poses: readonly Pose[];
  readonly fields: ReadonlySet<string>;
  readonly timing: EffectTiming;
}

// A pose's value of a field named by a string, as a layer names its fields.
function valueOf({ pose, field }: {
  pose: Pose;
  field: string;
}) {
  return new Map<string, PoseValue>(Object.entries(pose)).get(field);
}

// Every keyframe names every field, with a value the composition thread takes.
function isComposedPose({ pose, fields }: {
  pose: Pose;
  fields: ReadonlySet<string>;
}) {
  return [...fields].every(field => {
    const value = valueOf({
      pose,
      field
    });
    const kind = COMPOSED_PROPERTIES.get(field);
    return kind !== undefined && value !== undefined && (kind.isVector ? typeof value === "object" : typeof value === "number");
  });
}

/**
 * Whether the composition thread can run this animation as the engine would:
 * opacity, translate, scale and rotate, from the start, once, forwards, with
 * no delay and keyframes it can follow (two with any curve, or more with a
 * linear one, as Svelte's transitions make).
 */
export function isComposable({ poses, fields, timing }: Omit<ComposedMotion, "control">) {
  const curve = parseEasing(timing.easing);
  const isBezier = curve?.kind === EasingCurveKind.BEZIER;
  const isCurveFollowed = isBezier && (poses.length === 2 || isLinear(curve));
  const isTimed = timing.duration > 0 && Number.isFinite(timing.duration) && timing.delay === 0 && timing.endDelay === 0 &&
    timing.iterations === 1 && timing.direction === NORMAL_DIRECTION;
  const hasFields = fields.size > 0;
  const hasKeyframes = poses.length >= 2;
  return isCurveFollowed && isTimed && hasFields && hasKeyframes && poses.every(pose => isComposedPose({
    pose,
    fields
  }));
}

function easingOf({ compositor, easing }: {
  compositor: Compositor;
  easing: string;
}) {
  const curve = parseEasing(easing);
  const isCurved = curve?.kind === EasingCurveKind.BEZIER && !isLinear(curve);
  if (!isCurved) {
    return compositor.createLinearEasingFunction();
  }

  return compositor.createCubicBezierEasingFunction({
    x: curve.x1,
    y: curve.y1
  }, {
    x: curve.x2,
    y: curve.y2
  });
}

function animationOf({ compositor, field, motion }: {
  compositor: Compositor;
  field: string;
  motion: ComposedMotion;
}) {
  const kind = COMPOSED_PROPERTIES.get(field);
  const isKnown = kind !== undefined;
  if (!isKnown) {
    return null;
  }

  const easing = easingOf({
    compositor,
    easing: motion.timing.easing
  });
  const lastIndex = motion.poses.length - 1;
  const duration = timeSpanOf(motion.timing.duration);
  if (kind.isVector) {
    const animation = compositor.createVector3KeyFrameAnimation();
    animation.target = kind.target;
    animation.duration = duration;
    for (const [i, pose] of motion.poses.entries()) {
      const value = valueOf({
        pose,
        field
      });
      const isVector = typeof value === "object";
      if (isVector) {
        animation.insertKeyFrameWithEasingFunction(i / lastIndex, value, easing);
      }
    }

    return animation;
  }

  const animation = compositor.createScalarKeyFrameAnimation();
  animation.target = kind.target;
  animation.duration = duration;
  for (const [i, pose] of motion.poses.entries()) {
    const value = valueOf({
      pose,
      field
    });
    const isNumber = typeof value === "number";
    if (isNumber) {
      animation.insertKeyFrameWithEasingFunction(i / lastIndex, value, easing);
    }
  }

  return animation;
}

/**
 * Runs an animation of an element's opacity, translate, scale and rotate on the
 * composition thread, which goes on frame by frame however busy the UI thread
 * is, and starts with the next frame, with no layout pass to wait for.
 *
 * @returns What stops it, leaving the values where they are; null when the control cannot run one.
 */
export function startComposedMotion(motion: ComposedMotion) {
  const { control } = motion;
  if (!isAnimatable(control)) {
    return null;
  }

  const compositor = CompositionTarget.getCompositorForCurrentThread();
  const animations = [...motion.fields].flatMap(field => {
    const animation = animationOf({
      compositor,
      field,
      motion
    });
    return animation === null ? [] : [animation];
  });
  for (const animation of animations) {
    control.startAnimation(animation);
  }

  return () => {
    for (const animation of animations) {
      control.stopAnimation(animation);
    }
  };
}
