import { childSlotOf, neededChildSlotOf } from "#src/win2d/element/child-slot.js";
import { boxFrame } from "#src/win2d/element/element-boxes.js";
import type { ElementSize } from "#src/win2d/element/element-lifecycle.js";
import { createDrawnBrush } from "#src/win2d/effects/drawn-surface.js";
import { drawInsetShadows } from "./inset-shadow.ts";
import { GeometryBox } from "#src/css/parse/paint/clip/geometry-boxes.js";
import type { ShadowLayer } from "#src/css/parse/paint/box-shadow.js";
import type { SpriteVisual } from "#winui/microsoft/ui/composition/SpriteVisual";
import { ElementCompositionPreview } from "#winui/microsoft/ui/xaml/hosting/ElementCompositionPreview";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

/**
 * The inset shadows of one element: a sprite over its padding box, in its own
 * child-visual slot, which WinUI draws over the element's content (CSS draws an
 * inset shadow under it). It is drawn again only when the box changes.
 */
export class InsetSprite {
  private readonly element: FrameworkElement;
  private sprite: SpriteVisual | null = null;
  private drawn = "";

  constructor(element: FrameworkElement) {
    this.element = element;
  }

  /** Draws the layers into the element's padding box, the first on top. */
  place({ layers, size }: {
    layers: readonly ShadowLayer[];
    size: ElementSize;
  }) {
    const isUnset = layers.length === 0;
    if (isUnset) {
      return;
    }

    const { element } = this;
    const frame = boxFrame({
      element,
      box: GeometryBox.PADDING,
      size
    });
    const key = JSON.stringify([frame, layers]);
    const isDrawn = this.drawn === key;
    const isEmpty = frame.width === 0 || frame.height === 0;
    if (isDrawn || isEmpty) {
      return;
    }

    this.drawn = key;
    const sprite = this.sprite ?? this.build();
    sprite.offset = {
      x: frame.x,
      y: frame.y,
      z: 0
    };
    sprite.size = {
      x: frame.width,
      y: frame.height
    };
    sprite.brush = createDrawnBrush({
      compositor: sprite.compositor,
      width: frame.width,
      height: frame.height,
      scale: element.xamlRoot?.rasterizationScale ?? 1,
      draw: session => drawInsetShadows({
        session,
        layers,
        box: frame
      })
    });
  }

  private build() {
    const slot = neededChildSlotOf(this.element);
    const { compositor } = ElementCompositionPreview.getElementVisual(this.element);
    const sprite = compositor.createSpriteVisual();
    slot.container.children.insertAtTop(sprite);
    this.sprite = sprite;
    return sprite;
  }

  /** Takes the shadows off. */
  clear() {
    const { sprite } = this;
    const isPlaced = sprite !== null;
    if (isPlaced) {
      childSlotOf(this.element)?.container.children.remove(sprite);
      sprite.close();
    }

    this.sprite = null;
    this.drawn = "";
  }
}
