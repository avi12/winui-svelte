import { isFrameworkElement } from "#src/win2d/element/element-guard.js";
import { timeSpanOf } from "#src/components/convert/timing.js";
import { easedProgress } from "#src/css/translate/animation/eased-progress.js";
import { type Easing, EasingCurveKind, LINEAR, parseEasing } from "#src/css/translate/animation/easing.js";
import type { EasedTiming, EasedValue, EasingHost } from "#src/css/translate/animation/transition/eased-transition.js";
import { AnimationDelayBehavior } from "#winui/microsoft/ui/composition/AnimationDelayBehavior";
import type { Compositor } from "#winui/microsoft/ui/composition/Compositor";
import { CompositionTarget } from "#winui/microsoft/ui/xaml/media/CompositionTarget";

// Eases UIElement's Translation, Scale and Rotation with a Composition key frame
// animation (UIElement.StartAnimation), which runs on the compositor's thread.

const SAMPLES = 30;

function vector([x = 0, y = 0, depth = 0]: EasedValue) {
  return {
    x,
    y,
    z: depth
  };
}

// The key frames of a curve: its end alone for a cubic-bezier(), which Composition has; samples of any other.
function framesOf({ easing, from, to }: {
  easing: Easing;
  from: EasedValue;
  to: EasedValue;
}) {
  const count = easing.kind === EasingCurveKind.BEZIER ? 1 : SAMPLES;
  return Array.from({ length: count }, (_unused, i) => {
    const progress = (i + 1) / count;
    const share = easedProgress({
      easing,
      progress
    });
    return {
      progress,
      value: from.map((value, iPart) => value + ((to[iPart] ?? value) - value) * share)
    };
  });
}

function curveOf({ compositor, easing }: {
  compositor: Compositor;
  easing: Easing;
}) {
  const isCurve = easing.kind === EasingCurveKind.BEZIER;
  return isCurve ? compositor.createCubicBezierEasingFunction({
    x: easing.x1,
    y: easing.y1
  }, {
    x: easing.x2,
    y: easing.y2
  }) : compositor.createLinearEasingFunction();
}

function animationOf({ compositor, from, to, timing }: {
  compositor: Compositor;
  from: EasedValue;
  to: EasedValue;
  timing: EasedTiming;
}) {
  const easing = parseEasing(timing.easing) ?? LINEAR;
  const curve = curveOf({
    compositor,
    easing
  });
  const frames = framesOf({
    easing,
    from,
    to
  });
  const isVector = to.length > 1;
  if (isVector) {
    const animation = compositor.createVector3KeyFrameAnimation();
    animation.insertKeyFrame(0, vector(from));
    for (const { progress, value } of frames) {
      animation.insertKeyFrame(progress, vector(value), curve);
    }

    return animation;
  }

  const animation = compositor.createScalarKeyFrameAnimation();
  animation.insertKeyFrame(0, from[0] ?? 0);
  for (const { progress, value } of frames) {
    animation.insertKeyFrame(progress, value[0] ?? 0, curve);
  }

  return animation;
}

/** What the CSS runtime eases a transition of a transform with. */
export const easedTransitionHost = {
  run({ control, member, from, to, timing }) {
    if (!isFrameworkElement(control)) {
      throw new TypeError("a transition applies to a FrameworkElement");
    }

    const animation = animationOf({
      compositor: CompositionTarget.getCompositorForCurrentThread(),
      from,
      to,
      timing
    });
    animation.duration = timeSpanOf(timing.durationMs);
    animation.delayTime = timeSpanOf(Math.max(0, timing.delayMs));
    animation.delayBehavior = AnimationDelayBehavior.SetInitialValueBeforeDelay;
    animation.target = `${member.charAt(0).toUpperCase()}${member.slice(1)}`;
    control.startAnimation(animation);
  }
} satisfies EasingHost;
