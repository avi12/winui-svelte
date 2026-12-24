import { isFrameworkElement } from "#src/win2d/element/element-guard.js";
import { timeSpanOf } from "#src/components/convert/timing.js";
import { EasingCurveKind, parseEasing } from "#src/css/translate/animation/easing.js";
import { IDENTITY, matrixStruct } from "#src/css/translate/transform/solid/matrix.js";
import { placedMatrix } from "#src/css/translate/transform/solid/solid-placement.js";
import type { VisualPlacement } from "#src/css/translate/transform/solid/solid-placement.js";
import { resolvedLength } from "#src/css/translate/transform/solid/solid-steps.js";
import type { SolidHost } from "#src/css/translate/transform/solid/solid-writes.js";
import { resolveTransformOrigin } from "#src/css/translate/transform/transform-origin.js";
import { CompositionBackfaceVisibility } from "#winui/microsoft/ui/composition/CompositionBackfaceVisibility";
import type { Compositor } from "#winui/microsoft/ui/composition/Compositor";
import type { Visual } from "#winui/microsoft/ui/composition/Visual";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
import { ElementCompositionPreview } from "#winui/microsoft/ui/xaml/hosting/ElementCompositionPreview";

// `backface-visibility: hidden` in a window. Only the element's composition
// visual can hide its back, and WinUI refuses the element's own Rotation, Scale
// and TransformMatrix once the visual is handed out, so an element with a
// hidden back has all of its transforms on the visual, eased by the visual's
// implicit animations.

const TRANSLATION = "Translation";
const SCALE = "Scale";
const ROTATION = "RotationAngleInDegrees";
const FINAL_VALUE = "this.FinalValue";
const STARTING_VALUE = "this.StartingValue";
const DEFAULT_EASING = "ease";
const RESTING = {
  x: 0,
  y: 0,
  z: 0
};
const RESTING_SCALE = {
  x: 1,
  y: 1,
  z: 1
};

// The placement each control has now: one that is replaced glides, one that is dropped goes back to rest.
const placements = new WeakMap<object, VisualPlacement>();

function easingFunction({ compositor, easing }: {
  compositor: Compositor;
  easing: string | null;
}) {
  const curve = parseEasing(easing ?? DEFAULT_EASING);
  const isCurve = curve?.kind === EasingCurveKind.BEZIER;
  return isCurve ? compositor.createCubicBezierEasingFunction({
    x: curve.x1,
    y: curve.y1
  }, {
    x: curve.x2,
    y: curve.y2
  }) : compositor.createLinearEasingFunction();
}

function implicitAnimations({ compositor, transition }: {
  compositor: Compositor;
  transition: VisualPlacement["transition"];
}) {
  const collection = compositor.createImplicitAnimationCollection();
  const isStill = transition === null;
  if (isStill) {
    return collection;
  }

  const animations = [
    [TRANSLATION, compositor.createVector3KeyFrameAnimation()],
    [SCALE, compositor.createVector3KeyFrameAnimation()],
    [ROTATION, compositor.createScalarKeyFrameAnimation()]
  ] as const;
  for (const [property, animation] of animations) {
    const curve = parseEasing(transition.easing ?? DEFAULT_EASING);
    const isLine = curve?.kind === EasingCurveKind.POINTS;
    const straight = compositor.createLinearEasingFunction();
    for (const { input, output } of isLine ? curve.points : []) {
      animation.insertExpressionKeyFrame(input, `${STARTING_VALUE} + (${FINAL_VALUE} - ${STARTING_VALUE}) * ${output}`, straight);
    }

    animation.insertExpressionKeyFrame(
      1, FINAL_VALUE, isLine ? straight : easingFunction({
        compositor,
        easing: transition.easing
      })
    );
    animation.duration = timeSpanOf(transition.durationMs);
    animation.delayTime = timeSpanOf(Math.max(0, transition.delayMs));
    animation.target = property;
    collection.insert(property, animation);
  }

  return collection;
}

function place({ element, visual, placement }: {
  element: FrameworkElement;
  visual: Visual;
  placement: VisualPlacement;
}) {
  const size = {
    width: element.actualWidth,
    height: element.actualHeight
  };
  const { translate, rotate, scale, origin } = placement;
  visual.centerPoint = resolveTransformOrigin({
    value: origin,
    ...size
  }).absolute;
  // A turn that runs back to 0 keeps the axis it went out by
  const isTurned = rotate !== null;
  if (isTurned) {
    visual.rotationAxis = rotate.axis;
  }

  visual.rotationAngleInDegrees = rotate?.degrees ?? 0;
  visual.scale = scale?.factors ?? RESTING_SCALE;
  visual.properties.insertVector3(
    TRANSLATION, translate === null ? RESTING : {
      x: resolvedLength({
        length: translate.x,
        whole: size.width
      }),
      y: resolvedLength({
        length: translate.y,
        whole: size.height
      }),
      z: translate.z
    }
  );
  visual.transformMatrix = matrixStruct(
    placedMatrix({
      placement,
      size
    })
  );
}

function rest(visual: Visual) {
  visual.implicitAnimations = visual.compositor.createImplicitAnimationCollection();
  visual.backfaceVisibility = CompositionBackfaceVisibility.Inherit;
  visual.rotationAngleInDegrees = 0;
  visual.scale = RESTING_SCALE;
  visual.properties.insertVector3(TRANSLATION, RESTING);
  visual.transformMatrix = matrixStruct(IDENTITY);
}

function placeVisual({ element, placement }: {
  element: FrameworkElement;
  placement: VisualPlacement;
}) {
  ElementCompositionPreview.setIsTranslationEnabled(element, true);
  const visual = ElementCompositionPreview.getElementVisual(element);
  const { compositor } = visual;
  const still = implicitAnimations({
    compositor,
    transition: null
  });
  const eased = implicitAnimations({
    compositor,
    transition: placement.transition
  });
  const isReplacing = placements.has(element);
  placements.set(element, placement);
  visual.backfaceVisibility = CompositionBackfaceVisibility.Hidden;
  visual.implicitAnimations = isReplacing ? eased : still;
  place({
    element,
    visual,
    placement
  });
  visual.implicitAnimations = eased;
  let pending: ReturnType<typeof setTimeout> | null = null;
  // A new size moves the pivot, which CSS does not ease
  const unsubscribe = element.onSizeChanged(() => {
    pending ??= setTimeout(() => {
      pending = null;
      visual.implicitAnimations = still;
      place({
        element,
        visual,
        placement
      });
      visual.implicitAnimations = eased;
    });
  });
  return () => {
    unsubscribe();
    clearTimeout(pending ?? undefined);
    setTimeout(() => {
      const isDropped = placements.get(element) === placement;
      if (isDropped) {
        placements.delete(element);
        rest(visual);
      }
    });
  };
}

/** What the CSS runtime places an element with a hidden back face with. */
export const visualPlacementHost = {
  placeVisual({ control, placement }) {
    if (!isFrameworkElement(control)) {
      throw new TypeError("backface-visibility applies to a FrameworkElement");
    }

    return placeVisual({
      element: control,
      placement
    });
  }
} satisfies SolidHost;
