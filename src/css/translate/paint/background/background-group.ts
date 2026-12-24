import { backgroundLayersOf, BackgroundLonghand, svgFileIn, writtenImages } from "#src/css/parse/background/background-layers.js";
import type { BackgroundLayer, BackgroundSpec } from "#src/css/parse/background/background-schema.js";
import { isOpaqueFile } from "#src/css/parse/background/background-image.js";
import { BrushEdge, brushEdgeOf, imageBrushXaml } from "#src/css/parse/background/image-brush.js";
import { parseColor } from "#src/css/parse/color/colors.js";
import { isFullyClear } from "#src/css/parse/gradient/opaque.js";
import { PaintTarget } from "#src/css/parse/gradient/targets.js";
import { MaskFit, MaskSourceKind } from "#src/css/parse/paint/mask/mask-schema.js";
import { parseGradient } from "#src/css/parse/paint/gradients.js";
import { GeometryBox } from "#src/css/parse/paint/clip/geometry-boxes.js";
import { parseVariable } from "#src/css/parse/math/values.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import { OUTPUT_CONTENT, OUTPUT_WRITE, setter } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { gradientOutputs, isPlainGradient, isTextClip, STAND_IN_IMAGE } from "./background-image.ts";
import { expandPosition } from "./background-position.ts";

// `background-image` with files, layers and the longhands that lay them out.
// One image that an ImageBrush of WinUI's draws at every size is that brush in
// the Style; anything else is painted on a surface the size of the element.

const COLOR = "background-color";
const POSITION = "background-position";
const NONE = "none";
const BORDER_BOX = "border-box";
const FULL = 100;
const { IMAGE, POSITION_X, POSITION_Y, SIZE, REPEAT, ORIGIN, CLIP, BLEND } = BackgroundLonghand;

/**
 * The members of the background group. A window keeps its groups by their first
 * member, and `background-image` is the gradient group's.
 */
export const BACKGROUND_MEMBERS = [SIZE, IMAGE, POSITION_X, POSITION_Y, REPEAT, ORIGIN, CLIP, BLEND];

/** What the background group needs of a window: where a stylesheet's files are. */
export interface BackgroundFiles {
  /** The address WinUI opens for a file as a rule names it. */
  addressOf(url: string): string;
  /** Whether the window has what paints layers, which only a `<style>` that needs it brings; absent for the build. */
  canPaint?(): boolean;
}

function valuesOf(input: GroupInput) {
  return new Map(BACKGROUND_MEMBERS.flatMap(longhand => {
    const declaration = input.computed.get(longhand);
    return declaration === undefined ? [] : [[longhand, declaration.value] as const];
  }));
}

// The color under the layers: a XAML color, or the key of a brush only the running app reads.
function colorOf(input: GroupInput) {
  const declaration = input.computed.get(COLOR);
  const isMissing = declaration === undefined;
  if (isMissing) {
    return null;
  }

  const color = parseColor(declaration.value);
  const isKnown = color !== null;
  if (isKnown) {
    return isFullyClear(color) ? null : color;
  }

  const reference = parseVariable(declaration.value);
  const resource = reference === null ? null : input.options.resolveVariable({
    declaration,
    name: reference.name,
    kind: "Brush"
  });
  return resource?.isFound === true ? { key: resource.key } : null;
}

// Whether nothing under a layer shows: a file that has no transparency by its name, over the whole element.
function isCovering({ source, size }: BackgroundLayer) {
  const isWhole = size === MaskFit.COVER || (typeof size === "object" && size.width?.percent === FULL && size.height?.percent === FULL);
  return source.kind === MaskSourceKind.IMAGE && isOpaqueFile(source.url) && isWhole;
}

// A gradient has no size of its own, so unless it is told one it fills the element.
function fillsElement({ size, position }: BackgroundLayer) {
  const isMoved = [position?.x, position?.y].some(length => (length?.pixels ?? 0) !== 0);
  const isWhole = typeof size !== "object" || [size.width, size.height].every(length => length === null || (length.percent === FULL && length.pixels === 0));
  return isWhole && !isMoved;
}

// The one image of a background as a brush; null where it has to be painted.
function alone({ layer, input, reader, files }: {
  layer: BackgroundLayer;
  input: GroupInput;
  reader: Reader;
  files: BackgroundFiles | undefined;
}) {
  const edge = brushEdgeOf(layer);
  const isPainted = edge === null;
  if (isPainted) {
    return null;
  }

  const sizing = edge === BrushEdge.OUTER ? [setter({
    property: "BackgroundSizing",
    value: edge
  })] : [];
  const isFile = layer.source.kind === MaskSourceKind.IMAGE;
  if (!isFile) {
    const [image = ""] = writtenImages(reader.declaration.value);
    const result = parseGradient(image);
    const isWhole = result.isValid && fillsElement(layer);
    return isWhole ? [...gradientOutputs({
      gradient: result.gradient,
      input,
      reader
    }), ...sizing] : null;
  }

  const isText = isTextClip(input.computed);
  const isOverColor = !isText && colorOf(input) !== null && !isCovering(layer);
  const xaml = isOverColor ? null : imageBrushXaml({
    layer,
    sourceOf: url => files?.addressOf(url) ?? url
  });
  return xaml === null ? null : [{
    kind: OUTPUT_CONTENT,
    property: isText ? "Foreground" : "Background",
    xaml
  } as const, ...sizing];
}

function painted({ layers, input, reader, files }: {
  layers: readonly BackgroundLayer[];
  input: GroupInput;
  reader: Reader;
  files: BackgroundFiles | undefined;
}) {
  const isPainterMissing = files?.canPaint?.() === false;
  if (isPainterMissing) {
    reader.error(`${IMAGE}: this one is tiles, several layers or a size in px, whose painter comes with a <style> that has one: write the background there, or give the image background-size: cover or background-repeat: no-repeat`);
    return [];
  }

  if (isTextClip(input.computed)) {
    reader.error(`${CLIP}: text takes one image, which a brush of WinUI's draws: a gradient, or a file with background-size: cover, contain or 100% 100%`);
    return [];
  }

  const svg = svgFileIn(layers);
  const isUnpaintable = svg !== undefined;
  if (isUnpaintable) {
    reader.error(`${IMAGE}: ${svg} is an SVG, which WinUI draws as the only image of an element, once, with background-size: cover, contain, 100% 100% or percentages (write background-repeat: no-repeat); use a PNG for tiles, layers and sizes in px`);
    return [];
  }

  const { clip } = layers.at(-1) ?? {};
  const spec: BackgroundSpec = {
    color: colorOf(input),
    ...clip !== undefined && {
       clip 
    },
    layers: [...layers]
  };
  return [{
    kind: OUTPUT_WRITE,
    target: PaintTarget.LAYERS,
    value: JSON.stringify(spec)
  } as const];
}

/** Whether a background is painted in the content box, which no brush is mapped to. */
export function isContentClip(computed: GroupInput["computed"]) {
  return computed.get(CLIP)?.value.trim().toLowerCase() === GeometryBox.CONTENT;
}

// The longhands of an element without an image: only its color can be drawn, in the box the clip names.
function withoutImage(input: GroupInput) {
  const isBare = !BACKGROUND_MEMBERS.some(longhand => longhand !== IMAGE && input.computed.has(longhand));
  if (isBare) {
    return [];
  }

  const result = backgroundLayersOf(new Map([...valuesOf(input), [IMAGE, STAND_IN_IMAGE], ...isTextClip(input.computed) ? [[CLIP, BORDER_BOX] as const] : []]));
  if (!result.isValid) {
    input.reading(result.member).error(result.reason);
    return [];
  }

  const color = isContentClip(input.computed) ? colorOf(input) : null;
  return color === null ? [] : [{
    kind: OUTPUT_WRITE,
    target: PaintTarget.LAYERS,
    value: JSON.stringify({
      color,
      clip: GeometryBox.CONTENT,
      layers: []
    } satisfies BackgroundSpec)
  } as const];
}

/** What draws a background that is more than one plain gradient. */
export function lowerBackground({ input, files }: {
  input: GroupInput;
  files: BackgroundFiles | undefined;
}) {
  const { computed } = input;
  const hasImage = writtenImages(computed.get(IMAGE)?.value ?? NONE).length > 0;
  if (!hasImage) {
    return withoutImage(input);
  }

  if (isPlainGradient(computed)) {
    return [];
  }

  const values = valuesOf(input);
  // The text is no box to lay an image out in
  const result = backgroundLayersOf(isTextClip(computed) ? new Map([...values, [CLIP, BORDER_BOX]]) : values);
  if (!result.isValid) {
    input.reading(result.member).error(result.reason);
    return [];
  }

  const reader = input.reading(IMAGE);
  const { layers } = result;
  const [first] = layers;
  const isSingle = first !== undefined && layers.length === 1;
  return (isSingle ? alone({
    layer: first,
    input,
    reader,
    files
  }) : null) ?? painted({
    layers,
    input,
    reader,
    files
  });
}

/**
 * The property group of `background-image` beyond one plain gradient, with
 * `background-size`, `-position`, `-repeat`, `-origin`, `-clip` and
 * `-blend-mode`. A sheet that uses one registers it (`registerPropertyGroups`);
 * what paints the layers is a group of its own (`backgroundLayerGroups`).
 */
export function backgroundGroups(files?: BackgroundFiles) {
  return [{
    members: BACKGROUND_MEMBERS,
    lower: input => lowerBackground({
      input,
      files
    }),
    shorthands: new Map([[POSITION, expandPosition]])
  }] satisfies PropertyGroup[];
}

/** What paints a background in layers: the window's is `winui-svelte/css/background-layers`'s. */
export interface LayersHost {
  /** Paints the background of `json` now, on every resize and on every change of the theme; returns what takes it off. */
  paintLayers(input: {
    control: object;
    json: string;
  }): () => void;
}

/** The group that applies the write of a background in layers. Its member is no property, only its name: the background group reads the declarations. */
export function backgroundLayerGroups(host: LayersHost) {
  return [{
    members: [PaintTarget.LAYERS],
    lower: () => [],
    writes: {
      [PaintTarget.LAYERS]({ control, value }) {
        return host.paintLayers({
          control,
          json: value
        });
      }
    }
  }] satisfies PropertyGroup[];
}
