import { boxOutline, fittedRadii } from "#src/css/parse/paint/clip/corner-curves.js";
import { FillRule } from "#src/win2d/context-2d/names.js";
import type { ShadowLayer } from "#src/css/parse/paint/box-shadow.js";
import { rectangleCommands } from "#src/win2d/geometry/rectangle-commands.js";
import { colorOfArgb } from "#src/win2d/geometry/argb.js";
import { geometryOfCommands } from "#src/win2d/geometry/path-geometry.js";
import { drawImage, fillGeometry } from "#src/win2d/canvas/draw.js";
import type { BoxFrame } from "#src/win2d/element/element-boxes.js";
import { CanvasCommandList } from "#winui/microsoft/graphics/canvas/CanvasCommandList";
import type { CanvasDrawingSession } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";
import { GaussianBlurEffect } from "#winui/microsoft/graphics/canvas/effects/GaussianBlurEffect";

// `box-shadow: inset`: the shadow a frame around the padding box casts into it.
// The frame has a hole, the box made smaller by the spread and moved by the
// offset; it is blurred and drawn only inside the box.

const SIGMAS_PER_BLUR_RADIUS = 2;
const BLEED_SIGMAS = 3;

/** The size and the corners of the padding box a shadow falls into. */
export type ShadowBox = Omit<BoxFrame, "x" | "y">;

/** The hole of the frame that casts a layer: the box within the spread, moved by the offset. */
export function insetHole({ layer, box }: {
  layer: ShadowLayer;
  box: ShadowBox;
}) {
  const { spread } = layer;
  const [width, height] = [Math.max(0, box.width - 2 * spread), Math.max(0, box.height - 2 * spread)];
  return {
    x: layer.x + spread,
    y: layer.y + spread,
    width,
    height,
    radii: fittedRadii({
      radii: box.radii.map(({ x, y }) => ({
        x: Math.max(0, x - spread),
        y: Math.max(0, y - spread)
      })),
      width,
      height
    })
  };
}

function frameCommands({ layer, box }: {
  layer: ShadowLayer;
  box: ShadowBox;
}) {
  const reach = Math.max(Math.abs(layer.x), Math.abs(layer.y)) + Math.abs(layer.spread) + layer.blur / SIGMAS_PER_BLUR_RADIUS * BLEED_SIGMAS + 1;
  const hole = insetHole({
    layer,
    box
  });
  const isClosed = hole.width === 0 || hole.height === 0;
  return [
    ...rectangleCommands({
      x: -reach,
      y: -reach,
      width: box.width + 2 * reach,
      height: box.height + 2 * reach
    }),
    ...isClosed ? [] : boxOutline({
      ...hole,
      curvatures: []
    })
  ];
}

/** Draws the inset layers of a `box-shadow`, the first on top, on a session whose origin is the box's. */
export function drawInsetShadows({ session, layers, box }: {
  session: CanvasDrawingSession;
  layers: readonly ShadowLayer[];
  box: ShadowBox;
}) {
  const inside = geometryOfCommands({
    creator: session,
    commands: boxOutline({
      x: 0,
      y: 0,
      ...box,
      curvatures: []
    }),
    rule: FillRule.NONZERO
  });
  const clip = session.createLayerWithOpacityAndClipGeometry(1, inside);
  for (const layer of layers.toReversed()) {
    const frame = CanvasCommandList.create(session);
    const drawing = frame.createDrawingSession();
    fillGeometry({
      session: drawing,
      geometry: geometryOfCommands({
        creator: drawing,
        commands: frameCommands({
          layer,
          box
        }),
        rule: FillRule.EVENODD
      }),
      paint: colorOfArgb(layer.color)
    });
    drawing.close();
    const blurred = new GaussianBlurEffect();
    blurred.source = frame;
    blurred.blurAmount = layer.blur / SIGMAS_PER_BLUR_RADIUS;
    drawImage({
      session,
      image: blurred
    });
  }

  clip.close();
}
