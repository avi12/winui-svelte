import { GradientSpecKind } from "#src/css/parse/gradient/shared.js";
import type { BrushGradient } from "#src/css/parse/gradient/shared.js";
import { resolveSized } from "#src/css/parse/gradient/resolve.js";
import { readSizedSpec } from "#src/css/parse/gradient/spec.js";
import { maskTiles } from "#src/css/parse/paint/mask/mask-layout.js";
import type { Area, MaskTiles } from "#src/css/parse/paint/mask/mask-layout.js";
import { MaskOperator, MaskSourceKind } from "#src/css/parse/paint/mask/mask-schema.js";
import type { MaskGradient, MaskLayer, MaskSource } from "#src/css/parse/paint/mask/mask-schema.js";
import { colorOfArgb } from "#src/win2d/geometry/argb.js";
import { drawBitmap, fillRectangle } from "#src/win2d/canvas/draw.js";
import { CanvasImageBrush } from "#winui/microsoft/graphics/canvas/brushes/CanvasImageBrush";
import { CanvasLinearGradientBrush } from "#winui/microsoft/graphics/canvas/brushes/CanvasLinearGradientBrush";
import { CanvasRadialGradientBrush } from "#winui/microsoft/graphics/canvas/brushes/CanvasRadialGradientBrush";
import { CanvasAlphaMode } from "#winui/microsoft/graphics/canvas/CanvasAlphaMode";
import type { CanvasBitmap } from "#winui/microsoft/graphics/canvas/CanvasBitmap";
import { CanvasCommandList } from "#winui/microsoft/graphics/canvas/CanvasCommandList";
import { CanvasComposite } from "#winui/microsoft/graphics/canvas/CanvasComposite";
import type { CanvasDrawingSession } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";
import { CanvasEdgeBehavior } from "#winui/microsoft/graphics/canvas/CanvasEdgeBehavior";
import { CanvasImageInterpolation } from "#winui/microsoft/graphics/canvas/CanvasImageInterpolation";
import { LuminanceToAlphaEffect } from "#winui/microsoft/graphics/canvas/effects/LuminanceToAlphaEffect";

// The layers of a mask drawn with Win2D: each layer's tile is a command list,
// repeated by an image brush over what the layer covers, and the layers meet
// from the last to the first with their operators.

const OPAQUE = 1;
const COMPOSITES = new Map<MaskOperator | undefined, CanvasComposite>([
  [undefined, CanvasComposite.SourceOver],
  [MaskOperator.SUBTRACT, CanvasComposite.SourceOut],
  [MaskOperator.INTERSECT, CanvasComposite.SourceIn],
  [MaskOperator.EXCLUDE, CanvasComposite.Xor]
]);

/** Where a mask layer goes: the box it is placed in and the one it shows in, in px of the surface. */
export interface MaskPlacement {
  readonly area: Area;
  readonly clip: Area;
}

type Session = CanvasDrawingSession;

// A gradient's terms in px of its tile.
function gradientBrush({ session, gradient, tile }: {
  session: Session;
  gradient: MaskGradient;
  tile: Area;
}) {
  const [across, down] = gradient.isAbsolute === true ? [1, 1] : [tile.width, tile.height];
  const stops = gradient.stops.map(({ color, offset }) => ({
    color: colorOfArgb(color),
    position: offset
  }));
  const edges = gradient.isRepeating === true ? CanvasEdgeBehavior.Wrap : CanvasEdgeBehavior.Clamp;
  const isLinear = gradient.kind === GradientSpecKind.LINEAR;
  if (isLinear) {
    const brush = CanvasLinearGradientBrush.createWithEdgeBehaviorAndAlphaMode(session, stops, edges, CanvasAlphaMode.Premultiplied);
    brush.startPoint = {
      x: gradient.start.x * across,
      y: gradient.start.y * down
    };
    brush.endPoint = {
      x: gradient.end.x * across,
      y: gradient.end.y * down
    };
    return brush;
  }

  const brush = CanvasRadialGradientBrush.createWithEdgeBehaviorAndAlphaMode(session, stops, edges, CanvasAlphaMode.Premultiplied);
  brush.center = {
    x: gradient.center.x * across,
    y: gradient.center.y * down
  };
  brush.radiusX = gradient.radiusX * across;
  brush.radiusY = gradient.radiusY * down;
  return brush;
}

function maskGradientOf(gradient: BrushGradient) {
  return {
    ...gradient,
    stops: [...gradient.stops],
    isRepeating: gradient.spread !== undefined,
    isAbsolute: gradient.mapping !== undefined
  } satisfies MaskGradient;
}

function drawTile({ session, source, tile, bitmap }: {
  session: Session;
  source: MaskSource;
  tile: Area;
  bitmap: CanvasBitmap | null;
}) {
  const box = {
    x: 0,
    y: 0,
    width: tile.width,
    height: tile.height
  };
  const isImage = source.kind === MaskSourceKind.IMAGE;
  if (isImage) {
    if (bitmap !== null) {
      drawBitmap({
        session,
        bitmap,
        destination: box
      });
    }

    return;
  }

  const gradient = source.kind === MaskSourceKind.GRADIENT ? source.gradient : maskGradientOf(
                                                                                 resolveSized({
    spec: readSizedSpec(source.spec),
    width: tile.width,
    height: tile.height
  })
                                                                               );
  fillRectangle({
    session,
    ...box,
    paint: gradientBrush({
      session,
      gradient,
      tile
    })
  });
}

// What a command list holds once `draw` has drawn in it.
function recorded({ session, draw }: {
  session: Session;
  draw(list: Session): void;
}) {
  const list = CanvasCommandList.create(session);
  const drawing = list.createDrawingSession();
  draw(drawing);
  drawing.close();
  return list;
}

function layerImage({ session, layer, tiles, bitmap }: {
  session: Session;
  layer: MaskLayer;
  tiles: MaskTiles;
  bitmap: CanvasBitmap | null;
}) {
  const tile = recorded({
    session,
    draw: list => drawTile({
      session: list,
      source: layer.source,
      tile: tiles.tile,
      bitmap
    })
  });
  const image = recorded({
    session,
    draw(list) {
      const brush = CanvasImageBrush.createWithImage(list, tile);
      brush.sourceRectangle = {
        x: 0,
        y: 0,
        ...tiles.step
      };
      brush.extendX = CanvasEdgeBehavior.Wrap;
      brush.extendY = CanvasEdgeBehavior.Wrap;
      brush.transform = {
        m11: 1,
        m12: 0,
        m21: 0,
        m22: 1,
        m31: tiles.tile.x,
        m32: tiles.tile.y
      };
      fillRectangle({
        session: list,
        ...tiles.filled,
        paint: brush
      });
    }
  });
  if (layer.isLuminance !== true) {
    return image;
  }

  const luminance = new LuminanceToAlphaEffect();
  luminance.source = image;
  return luminance;
}

/**
 * Draws the layers of a mask, whose alpha is the mask, on a cleared session of
 * this size. `bitmaps` holds the image files by their url.
 */
export function drawMaskLayers({ session, layers, size, placementOf, bitmaps }: {
  session: Session;
  layers: readonly MaskLayer[];
  size: {
    width: number;
    height: number;
  };
  placementOf(layer: MaskLayer): MaskPlacement;
  bitmaps: ReadonlyMap<string, CanvasBitmap>;
}) {
  const everything = {
    x: 0,
    y: 0,
    ...size
  };
  let isFirst = true;
  for (const layer of layers.toReversed()) {
    const { source } = layer;
    const bitmap = source.kind === MaskSourceKind.IMAGE ? bitmaps.get(source.url) ?? null : null;
    const tiles = maskTiles({
      layer,
      ...placementOf(layer),
      natural: bitmap?.sizeInPixels ?? null
    });
    const image = tiles === null ? recorded({
      session,
      draw() {}
    }) : layerImage({
      session,
      layer,
      tiles,
      bitmap
    });
    session.drawImageAtCoordsWithSourceRectAndOpacityAndInterpolationAndComposite(
      image,
      0,
      0,
      everything,
      OPAQUE,
      CanvasImageInterpolation.Linear,
      // The last layer has none below it to meet
      isFirst ? CanvasComposite.SourceOver : COMPOSITES.get(layer.operator) ?? CanvasComposite.SourceOver
    );
    isFirst = false;
  }
}
