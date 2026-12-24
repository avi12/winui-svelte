import { GradientSpecKind } from "#src/css/parse/gradient/shared.js";
import { colorOfArgb } from "#src/win2d/geometry/argb.js";
import { loadBitmap, sharedDevice } from "#src/win2d/canvas/resources.js";
import type { GeometryBox } from "#src/css/parse/paint/clip/geometry-boxes.js";
import { MaskSourceKind, NO_CLIP } from "#src/css/parse/paint/mask/mask-schema.js";
import type { MaskGradient, MaskLayer } from "#src/css/parse/paint/mask/mask-schema.js";
import type { BoxFrame } from "#src/win2d/element/element-boxes.js";
import { createDrawnBrush } from "./drawn-surface.ts";
import { drawMaskLayers } from "./mask-surface.ts";
import type { CanvasBitmap } from "#winui/microsoft/graphics/canvas/CanvasBitmap";
import { CompositionMappingMode } from "#winui/microsoft/ui/composition/CompositionMappingMode";
import type { Compositor } from "#winui/microsoft/ui/composition/Compositor";

// The mask of an element as a Composition brush whose alpha is the mask: a
// gradient brush for one plain gradient, else a surface its layers are drawn on.

/** Where the mask is laid: the element's size, and how far the sprite that shows it reaches out of the element. */
export interface MaskArea {
  width: number;
  height: number;
  margin: number;
  /** Physical pixels per px of the window */
  scale: number;
  /** A box of the element, from its top left; the border box when none is named */
  frameOf(box: GeometryBox | undefined): Omit<BoxFrame, "radii">;
}

/**
 * Lays a gradient mask over the element's area: the gradient's points are
 * fractions of the element, and the sprite is `margin` larger on each side.
 */
function createGradientBrush({ compositor, gradient, area }: {
  compositor: Compositor;
  gradient: MaskGradient;
  area: MaskArea;
}) {
  const { width, height, margin } = area;
  function place(point: {
    x: number;
    y: number;
  }) {
    return {
      x: margin + point.x * width,
      y: margin + point.y * height
    };
  }

  const stops = gradient.stops.map(stop => compositor.createColorGradientStop(stop.offset, colorOfArgb(stop.color)));
  const isLinear = gradient.kind === GradientSpecKind.LINEAR;
  if (isLinear) {
    const brush = compositor.createLinearGradientBrush();
    brush.mappingMode = CompositionMappingMode.Absolute;
    brush.startPoint = place(gradient.start);
    brush.endPoint = place(gradient.end);
    for (const stop of stops) {
      brush.colorStops.append(stop);
    }

    return brush;
  }

  const brush = compositor.createRadialGradientBrush();
  brush.mappingMode = CompositionMappingMode.Absolute;
  brush.ellipseCenter = place(gradient.center);
  brush.ellipseRadius = {
    x: gradient.radiusX * width,
    y: gradient.radiusY * height
  };
  for (const stop of stops) {
    brush.colorStops.append(stop);
  }

  return brush;
}

/** The image files of a mask, by their url, so that a resize reads none again. */
export type MaskBitmaps = Map<string, CanvasBitmap>;

async function loadImages({ layers, bitmaps }: {
  layers: readonly MaskLayer[];
  bitmaps: MaskBitmaps;
}) {
  const urls = new Set(layers.flatMap(({ source }) => source.kind === MaskSourceKind.IMAGE ? [source.url] : []));
  await Promise.all(
          [...urls].map(async url => {
    if (!bitmaps.has(url)) {
      bitmaps.set(
        url, await loadBitmap({
          creator: sharedDevice(),
          source: url
        })
      );
    }
  })
        );
}

function moved({ frame, margin }: {
  frame: Omit<BoxFrame, "radii">;
  margin: number;
}) {
  return {
    x: frame.x + margin,
    y: frame.y + margin,
    width: frame.width,
    height: frame.height
  };
}

// The layers drawn on a surface of the sprite's size.
function createSurfaceBrush({ compositor, layers, bitmaps, area }: {
  compositor: Compositor;
  layers: readonly MaskLayer[];
  bitmaps: MaskBitmaps;
  area: MaskArea;
}) {
  const { margin, scale } = area;
  const size = {
    width: area.width + 2 * margin,
    height: area.height + 2 * margin
  };
  return createDrawnBrush({
    compositor,
    ...size,
    scale,
    draw: session => drawMaskLayers({
      session,
      layers,
      size,
      bitmaps,
      placementOf: ({ origin, clip }) => ({
        area: moved({
          frame: area.frameOf(origin),
          margin
        }),
        clip: clip === NO_CLIP ? {
          x: 0,
          y: 0,
          ...size
        } : moved({
          frame: area.frameOf(clip),
          margin
        })
      })
    })
  });
}

// One gradient over the whole element, which Composition's own brush paints at any size.
function plainGradient(layers: readonly MaskLayer[]) {
  const [layer, ...others] = layers;
  const isPlain = layer !== undefined && others.length === 0 && Object.keys(layer).length === 1;
  const source = isPlain ? layer.source : null;
  const isStretched = source?.kind === MaskSourceKind.GRADIENT && source.gradient.isRepeating !== true && source.gradient.isAbsolute !== true;
  return isStretched ? source.gradient : null;
}

/**
 * The brush of a mask: Composition's gradient brush for one plain gradient,
 * else a surface the layers are drawn on once their images have loaded.
 *
 * @throws {Error} when an image cannot be loaded
 */
export async function createMaskBrush({ compositor, layers, bitmaps, area }: {
  compositor: Compositor;
  layers: readonly MaskLayer[];
  bitmaps: MaskBitmaps;
  area: MaskArea;
}) {
  const gradient = plainGradient(layers);
  const isPlain = gradient !== null;
  if (isPlain) {
    return createGradientBrush({
      compositor,
      gradient,
      area
    });
  }

  await loadImages({
    layers,
    bitmaps
  });
  return createSurfaceBrush({
    compositor,
    layers,
    bitmaps,
    area
  });
}
