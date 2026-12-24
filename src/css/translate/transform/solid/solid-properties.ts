import { implicitSteps } from "./implicit-steps.ts";
import { type SolidHost, solidWrites } from "./solid-writes.ts";
import { axisText, placementText, SolidTarget, translationText, visualText } from "./solid-placement.ts";
import { parseSolidList } from "./solid-list.ts";
import { StepKind } from "./solid-steps.ts";
import { HIDDEN, isSolid, readBackface, readPerspective, readStyle, SOLID_MEMBERS, SolidMember, type SolidStyle, valueOf } from "./solid-style.ts";
import { isTransitioned, transitionEntries } from "#src/css/translate/animation/transition/transition-list.js";
import type { GroupInput, Output, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { OUTPUT_WRITE, setter } from "#src/css/translate/engine/property-kit.js";
import { provideSolidTransforms } from "#src/css/translate/transform/solid-provider.js";
import { ORIGIN_TARGET } from "#src/css/translate/transform/transform-origin.js";

export { usesSolidTransforms } from "./solid-style.ts";

// The transforms that need more than WinUI's two-dimensional ones: 3D
// functions, `rotate` about an axis, `translate` in percent, `perspective` and
// `backface-visibility`. UIElement has the same model as CSS (its Translation,
// Rotation about RotationAxis and Scale act after its TransformMatrix, as CSS's
// properties act after `transform`), so each property stays its own.

const TRANSITION_SOURCES: readonly string[] = [SolidMember.TRANSFORM, SolidMember.ROTATE, SolidMember.TRANSLATE, SolidMember.SCALE];
const FLAT_ORDER = "a list of translate, rotate and scale functions in that order";

function write({ target, value }: {
  target: string;
  value: string;
}) {
  return {
    kind: OUTPUT_WRITE,
    target,
    value
  } as const;
}

// The move, turn and scale as UIElement's own properties, which its transitions animate.
function facadeOutputs({ translate, rotate, scale, origin }: SolidStyle) {
  const outputs: Output[] = [];
  const hasTranslation = translate !== null;
  if (hasTranslation) {
    const isSized = translate.x.fraction !== 0 || translate.y.fraction !== 0;
    outputs.push(
      isSized ? write({
        target: SolidTarget.TRANSLATION,
        value: translationText.write(translate)
      }) : setter({
        property: "Translation",
        value: [translate.x.pixels, translate.y.pixels, translate.z].join(",")
      })
    );
  }

  const hasRotation = rotate !== null;
  if (hasRotation) {
    outputs.push(
      write({
        target: SolidTarget.AXIS,
        value: axisText(rotate)
      }),
      setter({
        property: "Rotation",
        value: String(rotate.degrees)
      })
    );
  }

  const hasScale = scale !== null;
  if (hasScale) {
    outputs.push(
      setter({
        property: "Scale",
        value: [scale.factors.x, scale.factors.y, scale.factors.z].join(",")
      })
    );
  }

  const isPivoted = hasRotation || hasScale;
  return isPivoted ? [...outputs, write({
    target: ORIGIN_TARGET,
    value: origin
  })] : outputs;
}

// The list as the element's own move, turn and scale where that is the same thing: a transition then animates it,
// and a list that only moves leaves RenderTransform to an animation.
function asFacades({ style, input }: {
  style: SolidStyle;
  input: GroupInput;
}) {
  const { steps, translate, rotate, scale } = style;
  const hasList = steps.length > 0;
  const isAlone = translate === null && rotate === null && scale === null;
  const implicit = isAlone && hasList ? implicitSteps(steps) : null;
  const isMove = implicit !== null && implicit.rotate === null && implicit.scale === null;
  const isAnimated = hasList && isTransitioned({
    input,
    member: SolidMember.TRANSFORM
  });
  const isUnanimated = isAnimated && implicit === null;
  if (isUnanimated) {
    input.reading(SolidMember.TRANSFORM).warn(`transition: transform animates only ${FLAT_ORDER}, with no translate, rotate or scale property beside it; this one is placed by its matrix, which WinUI does not animate${hasPerspective(input) ? "; write perspective on the element around it" : ""}`);
  }

  const isTakenApart = implicit !== null && (isMove || isAnimated);
  return isTakenApart ? {
    ...style,
    ...implicit,
    steps: []
  } satisfies SolidStyle : style;
}

function hasPerspective(input: GroupInput) {
  return (input.computed.get(SolidMember.TRANSFORM)?.value ?? "").toLowerCase().includes("perspective(");
}

// The transition of an element whose visual is written: one for whichever of its transforms is named.
function visualTransition(input: GroupInput) {
  const entry = transitionEntries(input).findLast(({ name }) => name === "all" || TRANSITION_SOURCES.includes(name));
  const isStill = entry === undefined || entry.durationMs === 0;
  return isStill ? null : {
    durationMs: entry.durationMs,
    delayMs: entry.delayMs,
    easing: entry.easing
  };
}

function visualOutputs({ style, input }: {
  style: SolidStyle;
  input: GroupInput;
}) {
  const { translate, rotate, scale, steps, origin, perspective } = asFacades({
    style,
    input
  });
  return [write({
    target: SolidTarget.VISUAL,
    value: visualText.write({
      translate,
      rotate,
      scale,
      steps,
      origin,
      perspective,
      transition: visualTransition(input)
    })
  })];
}

// Whether `transform` only moves, with no `translate` beside it: then it is the element's Translation.
function isPlacedByMove({ computed }: GroupInput) {
  const written = valueOf({
    values: computed,
    member: SolidMember.TRANSFORM
  });
  const isMovable = written !== null && isSolid(computed) && valueOf({
    values: computed,
    member: SolidMember.TRANSLATE
  }) === null;
  const list = isMovable ? parseSolidList(written) : null;
  return list?.isValid === true && list.steps.every(({ kind }) => kind === StepKind.TRANSLATE);
}

// Whether anything but a move is set: UIElement's Translation is the one property that stands beside a RenderTransform.
function isPlacedByMatrix(input: GroupInput) {
  function written(member: string) {
    return valueOf({
      values: input.computed,
      member
    });
  }

  const isListed = written(SolidMember.TRANSFORM) !== null && !isPlacedByMove(input);
  const isRefusing = written(SolidMember.PERSPECTIVE) !== null || isListed;
  return isSolid(input.computed) && written(SolidMember.BACKFACE) !== HIDDEN && isRefusing;
}

function lowerSolid(input: GroupInput) {
  if (!isSolid(input.computed)) {
    return checkOwn(input);
  }

  const style = readStyle(input);
  const isUnreadable = style === null;
  if (isUnreadable) {
    return [];
  }

  const isBackHidden = style.backface === HIDDEN;
  if (isBackHidden) {
    return visualOutputs({
      style,
      input
    });
  }

  const placed = asFacades({
    style,
    input
  });
  const { steps, origin, perspective } = placed;
  const hasMatrix = steps.length > 0 || perspective !== null;
  return [...facadeOutputs(placed), ...hasMatrix ? [write({
    target: SolidTarget.MATRIX,
    value: placementText.write({
      steps,
      origin,
      perspective
    })
  })] : []];
}

// What is written of the module's own properties where they change nothing (`none`, `visible`) is still checked.
function checkOwn(input: GroupInput) {
  readPerspective(input);
  readBackface(input);
  return [];
}

/**
 * The group of the transforms that take a third dimension or the element's
 * size: 3D functions and percentages in `transform`, `rotate` about an axis,
 * `translate` in percent, `perspective`, `perspective-origin` and
 * `backface-visibility`. Where an element has one, it lowers all of its
 * transforms and the plain groups step back. `host` hides a back face in a
 * window; the build needs none.
 */
export function solidTransformGroups(host?: SolidHost) {
  provideSolidTransforms({
    takes: input => isSolid(input.computed),
    isOnVisual: input => valueOf({
      values: input.computed,
      member: SolidMember.BACKFACE
    }) === HIDDEN,
    isPlacedByMove,
    refusesRenderTransform: isPlacedByMatrix
  });
  return [{
    members: [SolidMember.TRANSFORM, SolidMember.TRANSLATE, SolidMember.ROTATE, SolidMember.SCALE, SolidMember.ORIGIN, ...SOLID_MEMBERS],
    lower: lowerSolid,
    writes: solidWrites(host)
  }] satisfies PropertyGroup[];
}
