import { BlendModeName } from "#src/win2d/context-2d/names.js";
import type { CompositeOperation } from "#src/win2d/context-2d/names.js";
import type { Surface } from "#src/win2d/context-2d/surface.js";
import { IDENTITY } from "#src/win2d/geometry/matrix.js";
import { CanvasCommandList } from "#winui/microsoft/graphics/canvas/CanvasCommandList";
import { CanvasComposite } from "#winui/microsoft/graphics/canvas/CanvasComposite";
import type { CanvasDrawingSession } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";
import { CanvasImageInterpolation } from "#winui/microsoft/graphics/canvas/CanvasImageInterpolation";
import { BlendEffect } from "#winui/microsoft/graphics/canvas/effects/BlendEffect";
import { BlendEffectMode } from "#winui/microsoft/graphics/canvas/effects/BlendEffectMode";
import type { CanvasDevice } from "#winui/microsoft/graphics/canvas/CanvasDevice";

// The CSS blend modes. A Porter-Duff composite cannot say them: they read the
// pixels underneath, which Direct2D only gives to an effect, and never from the
// target being drawn to. So the region a drawing covers is copied aside (GPU to
// GPU), blended with the drawing, and written back over the same pixels.

const BLEND_EFFECT_MODES = new Map<CompositeOperation, BlendEffectMode>([
  [BlendModeName.MULTIPLY, BlendEffectMode.Multiply],
  [BlendModeName.SCREEN, BlendEffectMode.Screen],
  [BlendModeName.OVERLAY, BlendEffectMode.Overlay],
  [BlendModeName.DARKEN, BlendEffectMode.Darken],
  [BlendModeName.LIGHTEN, BlendEffectMode.Lighten],
  [BlendModeName.COLOR_DODGE, BlendEffectMode.ColorDodge],
  [BlendModeName.COLOR_BURN, BlendEffectMode.ColorBurn],
  [BlendModeName.HARD_LIGHT, BlendEffectMode.HardLight],
  [BlendModeName.SOFT_LIGHT, BlendEffectMode.SoftLight],
  [BlendModeName.DIFFERENCE, BlendEffectMode.Difference],
  [BlendModeName.EXCLUSION, BlendEffectMode.Exclusion],
  [BlendModeName.HUE, BlendEffectMode.Hue],
  [BlendModeName.SATURATION, BlendEffectMode.Saturation],
  [BlendModeName.COLOR, BlendEffectMode.Color],
  [BlendModeName.LUMINOSITY, BlendEffectMode.Luminosity]
]);

/** Win2D's mode for a blending operation, or undefined for a Porter-Duff one. */
export function blendModeOf(operation: CompositeOperation) {
  return BLEND_EFFECT_MODES.get(operation);
}

/** Records drawing into a command list; close it once it has been drawn. */
export function recordList({ device, record }: {
  device: CanvasDevice;
  record: (session: CanvasDrawingSession) => void;
}) {
  const list = new CanvasCommandList(device);
  const session = list.createDrawingSession();
  record(session);
  session.close();
  return list;
}

// The whole pixels of the surface that an image touches, or undefined for none.
function regionOf({ surface, image }: {
  surface: Surface;
  image: CanvasCommandList;
}) {
  const bounds = image.getBounds(surface.device);
  const { width, height } = surface.size;
  const left = Math.max(0, Math.floor(bounds.x));
  const top = Math.max(0, Math.floor(bounds.y));
  const right = Math.min(width, Math.ceil(bounds.x + bounds.width));
  const bottom = Math.min(height, Math.ceil(bounds.y + bounds.height));
  const isEmpty = !(right > left && bottom > top);
  return isEmpty ? undefined : {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top
  };
}

/** Blends a drawing, already in canvas pixels and clipped, with what is under it. */
export function blendOnto({ surface, foreground, mode }: {
  surface: Surface;
  foreground: CanvasCommandList;
  mode: BlendEffectMode;
}) {
  const region = regionOf({
    surface,
    image: foreground
  });
  const isNothing = region === undefined;
  if (isNothing) {
    return;
  }

  const effect = new BlendEffect();
  effect.background = surface.backdrop(region);
  effect.foreground = foreground;
  effect.mode = mode;
  surface.draw(session => {
    session.transform = IDENTITY;
    session.drawImageAtCoordsWithSourceRectAndOpacityAndInterpolationAndComposite(
      effect,
      region.x,
      region.y,
      region,
      1,
      CanvasImageInterpolation.NearestNeighbor,
      CanvasComposite.BoundedCopy
    );
  });
  effect.close();
}
