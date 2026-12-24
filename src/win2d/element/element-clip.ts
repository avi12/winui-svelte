import { cutOf, setVisualClipped } from "#src/css/controls/object/element-cuts.js";
import { boxFrame } from "./element-boxes.ts";
import { drawCornerBorder } from "./corner-border.ts";
import type { ElementSize } from "./element-lifecycle.ts";
import { compositorOf } from "./visual-measures.ts";
import type { Shown } from "./visual-measures.ts";
import type { ClipShape } from "#src/css/parse/paint/clip-shapes.js";
import { resolveClipShape } from "#src/css/parse/paint/clip-shapes.js";
import { ClipKind } from "#src/css/parse/paint/clip-resolve.js";
import { createGeometricClip } from "#src/win2d/geometry/clip-geometry.js";
import { ElementCompositionPreview } from "#winui/microsoft/ui/xaml/hosting/ElementCompositionPreview";
import { write } from "#src/renderer/host/values/reflect.js";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

// The clip of one element, on its own visual or on the sprite that draws it
// when it has effects. Layout updates come for any change in the window, so
// what is already in place is left alone.

const CLIP = "clip";

/** What `clip-path` and `corner-shape` do to one element's visual. */
export class ElementClip {
  private readonly element: FrameworkElement;
  private shape: ClipShape | null = null;
  private isElementClipSet = false;
  private takeBorderOff: (() => void) | null = null;
  // What the clip in place was made from: nothing is made again while it is the same.
  private placed = "";
  private carrier: Shown | null = null;

  constructor(element: FrameworkElement) {
    this.element = element;
  }

  /** Whether the element has a clip to draw. */
  get isSet() {
    return this.shape !== null;
  }

  /** The shape to clip to from the next `place` on, or none for null. */
  set(shape: ClipShape | null) {
    this.shape = shape;
    this.placed = "";
    const isClipping = shape !== null;
    if (isClipping) {
      this.claim(true);
    }
  }

  // An element with a Clip and a visual with one end the process, so the Clip goes before the visual's comes, and back after it
  private claim(isClipped: boolean) {
    setVisualClipped({
      control: this.element,
      isClipped
    });
  }

  /** Makes the next `place` draw again: an element that left the tree may come back with another visual. */
  forget() {
    this.placed = "";
  }

  /** Puts the clip on the sprite that shows the element's effects, or on the element without one. */
  place({ size, shown }: {
    size: ElementSize;
    shown: Shown | null;
  }) {
    const { element, shape } = this;
    const frame = boxFrame({
      element,
      box: shape?.box,
      size
    });
    const cut = cutOf(element);
    const key = JSON.stringify([frame, size, shown?.margin, cut]);
    const isInPlace = this.placed === key && this.carrier === shown;
    if (isInPlace) {
      return;
    }

    this.placed = key;
    this.carrier = shown;
    const outline = shape === null ? null : resolveClipShape({
      shape,
      ...frame
    });
    const compositor = compositorOf(element);
    function clipFor(margin: number) {
      return outline === null ? null : createGeometricClip({
        compositor,
        shape: outline,
        offset: {
          x: margin + frame.x,
          y: margin + frame.y
        },
        within: cut === undefined ? undefined : {
          ...cut,
          x: margin + cut.x,
          y: margin + cut.y
        }
      });
    }

    const isElementClipped = outline !== null && shown === null;
    const shouldSetElementClip = isElementClipped || this.isElementClipSet;
    if (shouldSetElementClip) {
      write(ElementCompositionPreview.getElementVisual(element), CLIP, isElementClipped ? clipFor(0) : null);
      this.isElementClipSet = isElementClipped;
    }

    const isSpriteClipped = shown !== null && (outline !== null || shown.isClipped);
    if (isSpriteClipped) {
      write(shown.sprite, CLIP, clipFor(shown.margin));
      shown.isClipped = outline !== null;
    }

    const isUnclipped = outline === null;
    if (isUnclipped) {
      this.claim(false);
    }

    this.takeBorderOff?.();
    const corners = shape?.kind === ClipKind.CORNERS ? shape : null;
    const isCornered = corners !== null && outline !== null;
    this.takeBorderOff = isCornered ? drawCornerBorder({
      element,
      outline,
      color: corners.border,
      size
    }) : null;
  }
}
