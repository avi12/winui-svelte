import { isDataAddress, isSvgFile } from "./background-image.ts";
import type { BackgroundLayer } from "./background-schema.ts";
import { MaskFit, MaskSourceKind, MaskTiling } from "#src/css/parse/paint/mask/mask-schema.js";
import { ZERO } from "#src/css/parse/paint/clip/clip-length.js";
import type { Length } from "#src/css/parse/paint/clip/clip-length.js";
import { GeometryBox } from "#src/css/parse/paint/clip/geometry-boxes.js";

// The one image an ImageBrush of WinUI's draws by itself at every size: fitted
// to the element, at its own size or at a share of the element's, once.

const FULL = 100;
const CENTER = 50;
const PLACES_X = new Map([[0, "Left"], [CENTER, "Center"], [FULL, "Right"]]);
const PLACES_Y = new Map([[0, "Top"], [CENTER, "Center"], [FULL, "Bottom"]]);
const XML_ESCAPES = new Map([["&", "&amp;"], ["<", "&lt;"], ["\"", "&quot;"]]);

/** How WinUI's Stretch names the fit of a brush's image. */
const BrushStretch = {
  NONE: "None",
  FILL: "Fill",
  COVER: "UniformToFill",
  CONTAIN: "Uniform"
} as const;
type BrushStretch = (typeof BrushStretch)[keyof typeof BrushStretch];

/** What an ImageBrush is told besides its image. */
interface BrushTerms {
  readonly stretch: BrushStretch;
  readonly attributes?: string;
  /** The transform in it, as XAML. */
  readonly transform?: string;
}

function isFull(length: Length | null) {
  return length?.percent === FULL && length.pixels === 0;
}

// An image at its own proportions, held at a side or the middle, and px from there.
function aligned({ layer, stretch }: {
  layer: BackgroundLayer;
  stretch: BrushStretch;
}) {
  const { x, y } = layer.position ?? {
    x: ZERO,
    y: ZERO
  };
  const [across, down] = [PLACES_X.get(x.percent), PLACES_Y.get(y.percent)];
  const isBetween = across === undefined || down === undefined;
  if (isBetween) {
    return null;
  }

  const isMoved = x.pixels !== 0 || y.pixels !== 0;
  return {
    stretch,
    attributes: ` AlignmentX="${across}" AlignmentY="${down}"`,
    ...isMoved && {
       transform: `<ImageBrush.Transform><TranslateTransform X="${x.pixels}" Y="${y.pixels}"/></ImageBrush.Transform>` 
    }
  } satisfies BrushTerms;
}

// An image stretched to a share of the element, which a transform in fractions of it keeps.
function shared({ layer, width, height }: {
  layer: BackgroundLayer;
  width: Length;
  height: Length;
}) {
  const { x, y } = layer.position ?? {
    x: ZERO,
    y: ZERO
  };
  const isInPixels = [width, height, x, y].some(({ pixels }) => pixels !== 0);
  if (isInPixels) {
    return null;
  }

  const [scaleX, scaleY] = [width.percent / FULL, height.percent / FULL];
  const [moveX, moveY] = [x.percent / FULL * (1 - scaleX), y.percent / FULL * (1 - scaleY)];
  return {
    stretch: BrushStretch.FILL,
    transform: `<ImageBrush.RelativeTransform><CompositeTransform ScaleX="${scaleX}" ScaleY="${scaleY}" TranslateX="${moveX}" TranslateY="${moveY}"/></ImageBrush.RelativeTransform>`
  } satisfies BrushTerms;
}

const KEYWORD_STRETCHES = new Map([[MaskFit.COVER, BrushStretch.COVER], [MaskFit.CONTAIN, BrushStretch.CONTAIN]] as const);

// An image that is drawn once: in a size of its own, in shares of the element, or fitted.
function onceTerms(layer: BackgroundLayer) {
  const { size } = layer;
  const isSized = typeof size === "object";
  if (isSized) {
    const { width, height } = size;
    return width === null || height === null ? null : shared({
      layer,
      width,
      height
    });
  }

  const isOwnSize = size === undefined;
  const isScaled = isOwnSize && layer.density !== undefined;
  return isScaled ? null : aligned({
    layer,
    stretch: isOwnSize ? BrushStretch.NONE : KEYWORD_STRETCHES.get(size) ?? BrushStretch.NONE
  });
}

function termsOf(layer: BackgroundLayer) {
  const { size } = layer;
  const isOnce = layer.across === MaskTiling.ONCE && layer.down === MaskTiling.ONCE;
  const isSized = typeof size === "object";
  const isStretched = isSized && isFull(size.width) && isFull(size.height);
  if (isStretched) {
    return { stretch: BrushStretch.FILL } satisfies BrushTerms;
  }

  const isMoved = layer.position !== undefined && (layer.position.x.pixels !== 0 || layer.position.y.pixels !== 0);
  const isCovered = size === MaskFit.COVER && !isMoved;
  if (isCovered) {
    return aligned({
      layer,
      stretch: BrushStretch.COVER
    });
  }

  return isOnce ? onceTerms(layer) : null;
}

function attribute(value: string) {
  return value.replaceAll(/[&<"]/gu, character => XML_ESCAPES.get(character) ?? character);
}

/** The edge of the border a brush is mapped to: BackgroundSizing's names. */
export const BrushEdge = {
  INNER: "InnerBorderEdge",
  OUTER: "OuterBorderEdge"
} as const;

/** The edge a layer's boxes come to; null for the boxes no brush is mapped to, or a layer that is blended. */
export function brushEdgeOf({ origin, clip, blend }: Pick<BackgroundLayer, "blend" | "clip" | "origin">) {
  const isWithinPadding = origin === GeometryBox.PADDING && (clip === undefined || clip === GeometryBox.PADDING);
  const isWithinBorder = origin === undefined && clip === undefined;
  const isBrushable = blend === undefined && (isWithinPadding || isWithinBorder);
  if (!isBrushable) {
    return null;
  }

  return isWithinBorder ? BrushEdge.OUTER : BrushEdge.INNER;
}

/** The XAML of the ImageBrush that draws a layer at every size of its element; null when no such brush does. `sourceOf` is the address WinUI opens for a file. */
export function imageBrushXaml({ layer, sourceOf }: {
  layer: BackgroundLayer;
  sourceOf(url: string): string;
}) {
  const { source } = layer;
  const isFile = source.kind === MaskSourceKind.IMAGE && !isDataAddress(source.url);
  const terms: BrushTerms | null = isFile ? termsOf(layer) : null;
  const isUndrawable = !isFile || terms === null;
  if (isUndrawable) {
    return null;
  }

  const { stretch, attributes = "", transform = "" } = terms;
  const address = attribute(sourceOf(source.url));
  const isSvg = isSvgFile(source.url);
  const [own, inner] = isSvg
    ? ["", `<ImageBrush.ImageSource><SvgImageSource UriSource="${address}"/></ImageBrush.ImageSource>`]
    : [` ImageSource="${address}"`, ""];
  return `<ImageBrush${own} Stretch="${stretch}"${attributes}>${inner}${transform}</ImageBrush>`;
}
