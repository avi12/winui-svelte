import { clear, setTransform } from "#src/win2d/canvas/draw.js";
import { sharedDevice } from "#src/win2d/canvas/resources.js";
import { CanvasComposition } from "#winui/microsoft/graphics/canvas/ui/composition/CanvasComposition";
import type { CanvasDrawingSession } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";
import { DirectXAlphaMode } from "#winui/microsoft/graphics/direct-x/DirectXAlphaMode";
import { DirectXPixelFormat } from "#winui/microsoft/graphics/direct-x/DirectXPixelFormat";
import type { CompositionGraphicsDevice } from "#winui/microsoft/ui/composition/CompositionGraphicsDevice";
import { CompositionStretch } from "#winui/microsoft/ui/composition/CompositionStretch";
import type { Compositor } from "#winui/microsoft/ui/composition/Compositor";

// A Composition surface drawn with Win2D, for what no Composition brush paints
// by itself: the layers of a mask, an inset shadow.

const CLEAR = {
  a: 0,
  r: 0,
  g: 0,
  b: 0
};

const graphicsDevices = new WeakMap<Compositor, CompositionGraphicsDevice>();

function graphicsDeviceOf(compositor: Compositor) {
  const known = graphicsDevices.get(compositor);
  const hasKnown = known !== undefined;
  if (hasKnown) {
    return known;
  }

  const device = CanvasComposition.createCompositionGraphicsDevice(compositor, sharedDevice());
  graphicsDevices.set(compositor, device);
  return device;
}

/**
 * The brush of a surface `draw` has drawn on in px, held in the window's own
 * pixels (`scale` of them to a px) and stretched over what it paints.
 */
export function createDrawnBrush({ compositor, width, height, scale, draw }: {
  compositor: Compositor;
  width: number;
  height: number;
  scale: number;
  draw(session: CanvasDrawingSession): void;
}) {
  const pixels = {
    width: Math.max(1, Math.ceil(width * scale)),
    height: Math.max(1, Math.ceil(height * scale))
  };
  const surface = graphicsDeviceOf(compositor)
    .createDrawingSurface2(pixels, DirectXPixelFormat.B8G8R8A8UIntNormalized, DirectXAlphaMode.Premultiplied);
  const session = CanvasComposition.createDrawingSession(surface);
  clear({
    session,
    color: CLEAR
  });
  setTransform({
    session,
    matrix: {
      m11: pixels.width / width,
      m12: 0,
      m21: 0,
      m22: pixels.height / height,
      m31: 0,
      m32: 0
    }
  });
  draw(session);
  session.close();
  const brush = compositor.createSurfaceBrush(surface);
  brush.stretch = CompositionStretch.Fill;
  return brush;
}
