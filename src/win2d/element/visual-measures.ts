import { FilterStepKind } from "#src/css/parse/paint/filters.js";
import type { VisualEffects } from "#src/css/parse/paint/visual-effects.js";
import type { ClipShape } from "#src/css/parse/paint/clip-shapes.js";
import type { SpriteVisual } from "#winui/microsoft/ui/composition/SpriteVisual";
import type { CompositionEffectBrush } from "#winui/microsoft/ui/composition/CompositionEffectBrush";
import type { CompositionVisualSurface } from "#winui/microsoft/ui/composition/CompositionVisualSurface";
import type { MaskBitmaps } from "#src/win2d/effects/mask-brush.js";
import type { UIElement } from "#winui/microsoft/ui/xaml/UIElement";
import { ElementCompositionPreview } from "#winui/microsoft/ui/xaml/hosting/ElementCompositionPreview";

// What CSS does to the drawing of one element, on its Composition visual: the
// effect graph of `filter`, `backdrop-filter`, `mix-blend-mode` and `mask-image`,
// and the clip of `clip-path`.
//
// An effect draws the element's own pixels, so the element must not draw them
// too: a sprite visual samples the element's visual through a visual surface
// (which renders it whatever its IsVisible), and the element's visual is hidden.
// The sprite sits in the child-visual slot of the element's parent, since the
// slot of the element itself is part of the visual the surface samples. A
// parent's slot is drawn over all of its children, so an element with an effect
// draws over the later siblings it overlaps; an element with no parent in the
// tree (a window's content) keeps its own pixels under its effect.

/** What one element's visual is made to do: the effects and the clip CSS gave it, and a blur a transition animates. */
export interface ElementVisual {
  /** The effects of `filter`, `backdrop-filter`, `mix-blend-mode` and `mask-image`; `NO_EFFECTS` takes them off. */
  setEffects(effects: VisualEffects): void;

  /** The shape of `clip-path`; null takes it off. */
  setClip(shape: ClipShape | null): void;

  /** The standard deviation of a blur that is added to the element's, or replaces its first, now; null takes it off. */
  setBlur(radius: number | null): void;
}

// A sprite that is drawing the element through its effects.
/** What an element visual is showing. */
export interface Shown {
  sprite: SpriteVisual;
  brush: CompositionEffectBrush;
  surface: CompositionVisualSurface;
  owner: UIElement;
  isHosted: boolean;
  isClipped: boolean;
  margin: number;
  signature: string;
  /** The image files of the mask, kept while the element is shown */
  bitmaps: MaskBitmaps;
  size: {
    width: number;
    height: number;
  };
  stop(): void;
}

const BLEED_SIGMAS = 3;

const SHADOW_SIGMA_PER_RADIUS = 2;

const NO_BLUR_RADIUS = 0;

export const TRANSPARENT = {
  a: 0,
  r: 0,
  g: 0,
  b: 0
};

/** The compositor of an element. */
export function compositorOf(element: UIElement) {
  return ElementCompositionPreview.getElementVisual(element).compositor;
}

// How far one step of the filter draws outside the element: three deviations of a blur, and a shadow's offset and blur
// (a backdrop filter stays inside the element).
function reachOf(step: VisualEffects["filter"][number]) {
  const isBlur = step.kind === FilterStepKind.BLUR;
  if (isBlur) {
    return step.radius * BLEED_SIGMAS;
  }

  const isShadow = step.kind === FilterStepKind.SHADOW;
  const shadowBlur = step.kind === FilterStepKind.SHADOW ? step.radius / SHADOW_SIGMA_PER_RADIUS * BLEED_SIGMAS : 0;
  return isShadow ? Math.max(Math.abs(step.x), Math.abs(step.y)) + shadowBlur : 0;
}

/** The margin the effects reach past the element. */
export function marginOf(effects: VisualEffects) {
  const reaches = effects.filter.map(step => reachOf(step));
  return Math.ceil(Math.max(0, ...reaches));
}

/** The radius of the first blur. */
export function firstBlurRadius(effects: VisualEffects) {
  const blur = effects.filter.find(step => step.kind === FilterStepKind.BLUR);
  return blur?.kind === FilterStepKind.BLUR ? blur.radius : null;
}

// The effects as the element is drawn with them: a transition's blur is the first of the filter.
/** The effects with a blur added. */
export function withBlur({ effects, radius }: {
  effects: VisualEffects;
  radius: number | null;
}) {
  const isAdded = radius !== null && firstBlurRadius(effects) === null;
  return isAdded ? {
    ...effects,
    filter: [{
      kind: FilterStepKind.BLUR,
      radius
    }, ...effects.filter]
  } satisfies VisualEffects : effects;
}

// The effects with the radius of the animated blur left out: what decides whether the graph must be built again.
/** A key that changes when the effects must be rebuilt. */
export function signatureOf(effects: VisualEffects) {
  return JSON.stringify({
    ...effects,
    filter: effects.filter.map(step => step.kind === FilterStepKind.BLUR ? {
      ...step,
      radius: NO_BLUR_RADIUS
    } : step)
  });
}
