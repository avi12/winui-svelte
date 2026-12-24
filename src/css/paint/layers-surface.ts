import type { PaintedBox } from "./background.ts";
import { conicBitmapPixels, conicBitmapSize, conicCenter } from "./conic-bitmap.ts";
import type { BackgroundLayer } from "#src/css/parse/background/background-schema.js";
import { GradientSpecKind } from "#src/css/parse/gradient/shared.js";
import { lengthPixels } from "#src/css/parse/paint/clip/clip-length.js";
import type { GeometryBox } from "#src/css/parse/paint/clip/geometry-boxes.js";
import { MaskSourceKind, NO_CLIP } from "#src/css/parse/paint/mask/mask-schema.js";
import type { MaskLayer } from "#src/css/parse/paint/mask/mask-schema.js";
import { drawImage, fillRectangle } from "#src/win2d/canvas/draw.js";
import { sharedDevice } from "#src/win2d/canvas/resources.js";
import { BlendModeName, memberOf } from "#src/win2d/context-2d/names.js";
import { blendModeOf, recordList } from "#src/win2d/context-2d/paint/blend.js";
import { boxFrame } from "#src/win2d/element/element-boxes.js";
import { drawMaskLayers } from "#src/win2d/effects/mask-surface.js";
import { colorOfArgb } from "#src/win2d/geometry/argb.js";
import { bufferOf } from "#src/winrt/winrt-buffers.js";
import { CanvasAlphaMode } from "#winui/microsoft/graphics/canvas/CanvasAlphaMode";
import { CanvasBitmap } from "#winui/microsoft/graphics/canvas/CanvasBitmap";
import type { CanvasDrawingSession } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";
import { BlendEffect } from "#winui/microsoft/graphics/canvas/effects/BlendEffect";
import type { ICanvasImage } from "#winui/microsoft/graphics/canvas/ICanvasImage";
import { CanvasImageSource } from "#winui/microsoft/graphics/canvas/ui/xaml/CanvasImageSource";
import { DirectXPixelFormat } from "#winui/microsoft/graphics/direct-x/DirectXPixelFormat";

// A background drawn with Win2D on a surface of the element's size: the color,
// then its layers from the last to the first, laid out as a mask's are.

const DOTS_PER_INCH = 96;
const CLEAR = {
  a: 0,
  r: 0,
  g: 0,
  b: 0
};
const CONIC_NAME = "conic";

/** The images of the layers by their address, as the window has loaded them. */
type LayerBitmaps = ReadonlyMap<string, CanvasBitmap>;

/** What to draw: the color by its XAML spelling, and the layers with the first on top. */
interface LayersPicture {
  readonly control: object;
  readonly box: PaintedBox;
  readonly color: string | null;
  readonly clip: GeometryBox | typeof NO_CLIP | undefined;
  readonly layers: readonly BackgroundLayer[];
  readonly bitmaps: LayerBitmaps;
}

// The boxes of the element, from the top left of what its Background covers.
function framesOf({ control, box }: Pick<LayersPicture, "box" | "control">) {
  return (name: GeometryBox | typeof NO_CLIP | undefined) => {
    const frame = boxFrame({
      element: control,
      box: name === NO_CLIP ? undefined : name,
      size: box.element
    });
    return {
      x: frame.x - box.x,
      y: frame.y - box.y,
      width: frame.width,
      height: frame.height
    };
  };
}

// A conic gradient has no Win2D brush: its pixels are a bitmap, stretched over the tile it is for.
function conicBitmap({ layer, frame, scale }: {
  layer: BackgroundLayer;
  frame: {
    width: number;
    height: number;
  };
  scale: number;
}) {
  const { source, size } = layer;
  const isConic = source.kind === GradientSpecKind.CONIC && typeof size === "object";
  if (!isConic) {
    return null;
  }

  const width = size.width === null ? frame.width : lengthPixels({
    length: size.width,
    reference: frame.width
  });
  const height = size.height === null ? frame.height : lengthPixels({
    length: size.height,
    reference: frame.height
  });
  const { spec } = source;
  const pixels = conicBitmapSize({
    width,
    height,
    scale
  });
  return CanvasBitmap.createFromBytes(
    sharedDevice(),
    bufferOf(
      conicBitmapPixels({
      spec,
      center: conicCenter({
        spec,
        width,
        height
      }),
      ...pixels
    })
    ),
    pixels.width,
    pixels.height,
    DirectXPixelFormat.B8G8R8A8UIntNormalized,
    DOTS_PER_INCH,
    CanvasAlphaMode.Premultiplied
  );
}

// A file of an image-set() is drawn at its pixels over its density, where no size is written.
function ownSize({ layer, bitmap }: {
  layer: BackgroundLayer;
  bitmap: CanvasBitmap | undefined;
}) {
  const { density = 1, size } = layer;
  const isScaled = density !== 1 && size === undefined && bitmap !== undefined;
  if (!isScaled) {
    return size === undefined ? {} : { size };
  }

  const { width, height } = bitmap.sizeInPixels;
  return {
    size: {
      width: {
        percent: 0,
        pixels: width / density
      },
      height: {
        percent: 0,
        pixels: height / density
      }
    }
  };
}

/** The brush's image of a background: a surface in the pixels of the screen. */
export function drawLayers({ control, box, color, clip, layers, bitmaps }: LayersPicture) {
  const device = sharedDevice();
  const frameOf = framesOf({
    control,
    box
  });
  const conics = new Map<string, CanvasBitmap>();
  const drawn = layers.map((layer, i) => {
    const conic = conicBitmap({
      layer,
      frame: frameOf(layer.origin),
      scale: box.scale
    });
    const isConic = conic !== null;
    const url = isConic ? `${CONIC_NAME}${i}` : "";
    if (isConic) {
      conics.set(url, conic);
    }

    const { source } = layer;
    const isMaskSource = source.kind !== GradientSpecKind.CONIC;
    const isFile = source.kind === MaskSourceKind.IMAGE;
    return {
      ...layer,
      source: isMaskSource ? source : {
        kind: MaskSourceKind.IMAGE,
        url
      },
      ...ownSize({
        layer,
        bitmap: isFile ? bitmaps.get(source.url) : undefined
      })
    } satisfies MaskLayer;
  });
  const images = new Map([...bitmaps, ...conics]);

  function drawColor(session: CanvasDrawingSession) {
    if (color !== null) {
      fillRectangle({
        session,
        ...frameOf(clip),
        paint: colorOfArgb(color)
      });
    }
  }

  function drawOver({ session, some }: {
    session: CanvasDrawingSession;
    some: readonly MaskLayer[];
  }) {
    drawMaskLayers({
      session,
      layers: some,
      size: {
        width: box.width,
        height: box.height
      },
      bitmaps: images,
      placementOf: layer => ({
        area: frameOf(layer.origin),
        clip: frameOf(layer.clip)
      })
    });
  }

  // Each layer blended with everything below it, which only an effect can read.
  function blended() {
    let below: ICanvasImage = recordList({
      device,
      record: drawColor
    });
    for (const [i, layer] of [...drawn.entries()].toReversed()) {
      const picture = recordList({
        device,
        record: session => drawOver({
          session,
          some: [layer]
        })
      });
      const name = memberOf({
        set: BlendModeName,
        value: layers[i]?.blend
      });
      const mode = name === undefined ? undefined : blendModeOf(name);
      const isPlain = mode === undefined;
      const under = below;
      if (isPlain) {
        below = recordList({
          device,
          record(session) {
            for (const image of [under, picture]) {
              drawImage({
                session,
                image
              });
            }
          }
        });
        continue;
      }

      const effect = new BlendEffect();
      effect.background = under;
      effect.foreground = picture;
      effect.mode = mode;
      below = effect;
    }

    return below;
  }

  const surface = new CanvasImageSource(device, box.width, box.height, DOTS_PER_INCH * box.scale, CanvasAlphaMode.Premultiplied);
  const session = surface.createDrawingSession(CLEAR);
  const isBlended = layers.some(({ blend }) => blend !== undefined);
  if (isBlended) {
    drawImage({
      session,
      image: blended()
    });
  } else {
    drawColor(session);
    drawOver({
      session,
      some: drawn
    });
  }

  session.close();
  for (const conic of conics.values()) {
    conic.close();
  }

  return surface;
}
