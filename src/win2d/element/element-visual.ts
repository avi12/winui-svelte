import { FilterStepKind } from "#src/css/parse/paint/filters.js";
import type { UIElement } from "#winui/microsoft/ui/xaml/UIElement";
import type { ElementVisual, Shown } from "./visual-measures.ts";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
import type { VisualEffects } from "#src/css/parse/paint/visual-effects.js";
import { isNoEffect, NO_EFFECTS } from "#src/css/parse/paint/visual-effects.js";
import type { ClipShape } from "#src/css/parse/paint/clip-shapes.js";
import { controllerOf, ElementFollower } from "./element-lifecycle.ts";
import { compositorOf, firstBlurRadius, marginOf, signatureOf, TRANSPARENT, withBlur } from "./visual-measures.ts";
import { boxFrame } from "./element-boxes.ts";
import { ElementClip } from "./element-clip.ts";
import type { ElementSize } from "./element-lifecycle.ts";
import { BLUR_PROPERTY, buildEffectGraph, shadowName } from "#src/win2d/effects/effect-graph.js";
import { parentElementOf } from "./element-guard.ts";
import { childSlotOf } from "./child-slot.ts";
import { ElementCompositionPreview } from "#winui/microsoft/ui/xaml/hosting/ElementCompositionPreview";
import { effectSource } from "#src/win2d/effects/composition.js";
import { releaseProjected } from "#winui/lifetime";
import { createMaskBrush } from "#src/win2d/effects/mask-brush.js";
import { Visibility } from "#winui/microsoft/ui/xaml/Visibility";

export { type ElementVisual } from "./visual-measures.ts";

const controllers = new WeakMap<UIElement, Controller>();

class Controller implements ElementVisual {
  private readonly element: FrameworkElement;
  private effects: VisualEffects = NO_EFFECTS;
  private readonly clip: ElementClip;
  private blur: number | null = null;
  private shown: Shown | null = null;
  private readonly follower: ElementFollower;

  constructor(element: FrameworkElement) {
    this.element = element;
    this.clip = new ElementClip(element);
    this.follower = new ElementFollower({
      element,
      arrange: size => this.arrange(size),
      onUnload: () => {
        this.hide();
        this.clip.forget();
      }
    });
  }

  setEffects(effects: VisualEffects) {
    this.effects = effects;
    this.refresh();
  }

  setClip(shape: ClipShape | null) {
    this.clip.set(shape);
    this.refresh();
  }

  setBlur(radius: number | null) {
    this.blur = radius;
    this.refresh();
  }

  private get wanted() {
    return withBlur({
      effects: this.effects,
      radius: this.blur
    });
  }

  // Brings the drawing in line with what is wanted: nothing, a clip, or a sprite.
  private refresh() {
    const isIdle = isNoEffect(this.wanted) && !this.clip.isSet;
    if (isIdle) {
      this.follower.stop();
      this.hide();
      this.clip.place({
        size: {
          width: 0,
          height: 0
        },
        shown: null
      });
      controllers.delete(this.element);
      return;
    }

    this.follower.start();
  }

  private arrange({ width, height }: ElementSize) {
    const { wanted } = this;
    const isEffect = !isNoEffect(wanted);
    if (isEffect) {
      this.showEffects({
        wanted,
        width,
        height
      });
    } else {
      this.hide();
    }

    this.clip.place({
      size: {
        width,
        height
      },
      shown: this.shown
    });
  }

  private showEffects({ wanted, width, height }: {
    wanted: VisualEffects;
    width: number;
    height: number;
  }) {
    const signature = signatureOf(wanted);
    const isStale = this.shown !== null && this.shown.signature !== signature;
    if (isStale) {
      this.hide();
    }

    const { shown } = this;
    const isShownMissing = shown === null;
    if (isShownMissing) {
      this.build({
        wanted,
        signature
      });
      return;
    }

    this.place({
      shown,
      wanted,
      width,
      height
    });
    const radius = this.blur ?? firstBlurRadius(this.effects);
    const hasRadius = radius !== null;
    if (hasRadius) {
      shown.brush.properties.insertScalar(BLUR_PROPERTY, radius);
    }
  }

  private build({ wanted, signature }: {
    wanted: VisualEffects;
    signature: string;
  }) {
    const { element } = this;
    const compositor = compositorOf(element);
    const parent = parentElementOf(element);
    const isHosted = parent !== null;
    const owner = parent ?? element;
    const slot = childSlotOf(owner);
    const isSlotMissing = slot === null;
    if (isSlotMissing) {
      throw new Error("the element or its parent already holds a Composition child visual of its own");
    }

    const visual = ElementCompositionPreview.getElementVisual(element);
    const surface = compositor.createVisualSurface();
    surface.sourceVisual = visual;
    const hasBlur = firstBlurRadius(wanted) !== null;
    const factory = compositor.createEffectFactory(
      buildEffectGraph({
        effects: wanted,
        sources: {
          source: effectSource("source"),
          backdrop: effectSource("backdrop"),
          mask: effectSource("mask"),
          shifted: ({ name }) => effectSource(name)
        }
      }), hasBlur ? [BLUR_PROPERTY] : null
    );
    const brush = factory.createBrush();
    const margin = marginOf(wanted);
    const sourceBrush = compositor.createSurfaceBrush(surface);
    brush.setSourceParameter("source", sourceBrush);
    let iShadow = 0;
    for (const step of wanted.filter) {
      const isShadow = step.kind === FilterStepKind.SHADOW;
      if (isShadow) {
        const shifted = compositor.createSurfaceBrush(surface);
        shifted.offset = {
          x: step.x,
          y: step.y
        };
        brush.setSourceParameter(shadowName(iShadow++), shifted);
      }
    }

    const hasBackdrop = wanted.backdrop.length > 0 || wanted.blend !== null;
    if (hasBackdrop) {
      brush.setSourceParameter("backdrop", compositor.createBackdropBrush());
    }

    const hasMask = wanted.mask.length > 0;
    if (hasMask) {
      brush.setSourceParameter("mask", compositor.createColorBrush(TRANSPARENT));
    }

    const sprite = compositor.createSpriteVisual();
    sprite.brush = brush;
    slot.container.children.insertAtTop(sprite);
    const shown: Shown = {
      sprite,
      brush,
      surface,
      owner,
      isHosted,
      isClipped: false,
      margin,
      signature,
      bitmaps: new Map(),
      size: {
        width: 0,
        height: 0
      },
      stop() {
        slot.container.children.remove(sprite);
        sprite.close();
        surface.close();
        const hasParent = parent !== null;
        if (hasParent) {
          releaseProjected(parent);
        }
      }
    };
    this.shown = shown;
    this.follower.arrange();
  }

  private async placeMask({ shown, wanted }: {
    shown: Shown;
    wanted: VisualEffects;
  }) {
    const { mask } = wanted;
    const isMaskMissing = mask.length === 0;
    if (isMaskMissing) {
      return;
    }

    const { element } = this;
    const { size } = shown;
    const brush = await createMaskBrush({
      compositor: compositorOf(element),
      layers: mask,
      bitmaps: shown.bitmaps,
      area: {
        ...size,
        margin: shown.margin,
        scale: element.xamlRoot?.rasterizationScale ?? 1,
        frameOf: box => boxFrame({
          element,
          box,
          size
        })
      }
    });
    const isCurrent = this.shown === shown && shown.size === size;
    if (isCurrent) {
      shown.brush.setSourceParameter("mask", brush);
    }
  }

  private place({ shown, wanted, width, height }: {
    shown: Shown;
    wanted: VisualEffects;
    width: number;
    height: number;
  }) {
    const { element } = this;
    const { margin, sprite } = shown;
    const origin = shown.isHosted ? element.transformToVisual(shown.owner).transformPoint({
      x: 0,
      y: 0
    }) : {
      x: 0,
      y: 0
    };
    const visual = ElementCompositionPreview.getElementVisual(element);
    sprite.size = {
      x: width + 2 * margin,
      y: height + 2 * margin
    };
    sprite.offset = {
      x: origin.x - margin,
      y: origin.y - margin,
      z: 0
    };
    sprite.isVisible = element.visibility === Visibility.Visible;
    sprite.opacity = element.opacity;
    const isChanged = shown.size.width !== width || shown.size.height !== height;
    if (isChanged) {
      shown.size = {
        width,
        height
      };
      this.sizeSurface({
        shown,
        width,
        height
      });
      void this.placeMask({
        shown,
        wanted
      });
    }

    if (shown.isHosted) {
      visual.isVisible = false;
    }
  }

  // The surface the sprite samples covers the element; the brush that paints it leaves the margin around it clear.
  private sizeSurface({ shown, width, height }: {
    shown: Shown;
    width: number;
    height: number;
  }) {
    const { surface } = shown;
    surface.sourceOffset = {
      x: -shown.margin,
      y: -shown.margin
    };
    surface.sourceSize = {
      x: width + 2 * shown.margin,
      y: height + 2 * shown.margin
    };
  }

  private hide() {
    const { shown, element } = this;
    shown?.stop();
    this.shown = null;
    const visual = ElementCompositionPreview.getElementVisual(element);
    visual.isVisible = element.visibility === Visibility.Visible;
  }
}

/**
 * The handle on what CSS does to one element's visual: made when asked for,
 * shared by `filter`, `clip-path` and a transition's blur, and let go of when
 * none of them wants anything of the element.
 */
export function elementVisualOf(element: FrameworkElement) {
  return controllerOf({
    controllers,
    element,
    create: () => new Controller(element)
  });
}
