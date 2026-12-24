import { childSlotOf } from "./child-slot.ts";
import { sidesOf } from "./element-boxes.ts";
import { colorOfArgb } from "#src/win2d/geometry/argb.js";
import { compositionGeometry } from "#src/win2d/geometry/clip-geometry.js";
import type { ResolvedClip } from "#src/css/parse/paint/clip-shapes.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { projectAs } from "#winui/lifetime";
import { ElementCompositionPreview } from "#winui/microsoft/ui/xaml/hosting/ElementCompositionPreview";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
import { SolidColorBrush } from "#winui/microsoft/ui/xaml/media/SolidColorBrush";

// The border of an element with a `corner-shape`: WinUI's own runs along the
// sides and is cut off with the corners, so the outline is stroked over it. The
// element's clip leaves the inner half of the stroke, which is as wide as the border.

function colorOf(element: FrameworkElement) {
  const brush = read(element, "borderBrush");
  const isUnset = brush === null || brush === undefined;
  if (isUnset) {
    return null;
  }

  try {
    return projectAs(brush, SolidColorBrush).color;
  } catch {
    // A gradient border has no one color to stroke the corners with
    return null;
  }
}

/**
 * Strokes the outline over the element's border, in `color` or else the color
 * of its BorderBrush; returns what takes it off, or null for an element with
 * no border or no color.
 */
export function drawCornerBorder({ element, outline, color, size }: {
  element: FrameworkElement;
  outline: ResolvedClip;
  color: string | null;
  size: {
    width: number;
    height: number;
  };
}) {
  const sides = sidesOf({
    element,
    property: "borderThickness"
  });
  const thickness = Math.max(sides.left, sides.top, sides.right, sides.bottom);
  const stroke = color === null ? colorOf(element) : colorOfArgb(color);
  const isBordered = thickness > 0 && stroke !== null;
  const slot = isBordered ? childSlotOf(element) : null;
  const hasNothingToDraw = slot === null || stroke === null;
  if (hasNothingToDraw) {
    return null;
  }

  const { compositor } = ElementCompositionPreview.getElementVisual(element);
  const visual = compositor.createShapeVisual();
  visual.size = {
    x: size.width,
    y: size.height
  };
  const shape = compositor.createSpriteShapeWithGeometry(
    compositionGeometry({
      compositor,
      shape: outline
    })
  );
  shape.strokeBrush = compositor.createColorBrushWithColor(stroke);
  shape.strokeThickness = 2 * thickness;
  visual.shapes.append(shape);
  slot.container.children.insertAtTop(visual);
  return () => {
    slot.container.children.remove(visual);
    visual.close();
  };
}
