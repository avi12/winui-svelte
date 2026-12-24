import { imageFileOf, isSvgFile } from "./background-image.ts";
import type { ImageFile } from "./background-image.ts";
import type { BackgroundLayer } from "./background-schema.ts";
import { fail, GradientSpecKind, isFailure } from "#src/css/parse/gradient/shared.js";
import type { ConicSpec } from "#src/css/parse/gradient/spec.js";
import { parseGradient } from "#src/css/parse/paint/gradients.js";
import { positionOf } from "#src/css/parse/paint/clip/position.js";
import { maskLayersOf, MaskLonghand } from "#src/css/parse/paint/mask/mask-longhands.js";
import { BLEND_MODES } from "#src/css/parse/paint/visual-effects.js";
import { splitCommas, splitWords } from "#src/css/parse/syntax/split.js";

// The longhands of `background` as layers. A mask is laid out by the same
// words, so its reader reads all but the image and the blend mode.

/** The longhands of `background` that say how its images are drawn. */
export const BackgroundLonghand = {
  IMAGE: "background-image",
  POSITION_X: "background-position-x",
  POSITION_Y: "background-position-y",
  SIZE: "background-size",
  REPEAT: "background-repeat",
  ORIGIN: "background-origin",
  CLIP: "background-clip",
  BLEND: "background-blend-mode"
} as const;

/** One of the `BackgroundLonghand` values. */
type BackgroundLonghand = (typeof BackgroundLonghand)[keyof typeof BackgroundLonghand];

const NONE = "none";
const NORMAL = "normal";
const LIST_SEPARATOR = ", ";
const START = "0px";
const PADDING_BOX = "padding-box";
const POSITION_WORDS = 2;
const PLACEHOLDER = "url(\"conic\")";
const MASK_NAMES = new Map<BackgroundLonghand, MaskLonghand>([
  [BackgroundLonghand.SIZE, MaskLonghand.SIZE],
  [BackgroundLonghand.REPEAT, MaskLonghand.REPEAT],
  [BackgroundLonghand.ORIGIN, MaskLonghand.ORIGIN],
  [BackgroundLonghand.CLIP, MaskLonghand.CLIP]
]);

// Which longhand cannot be read, and why.
function refused({ member, reason }: {
  member: BackgroundLonghand;
  reason: string;
}) {
  return {
    isValid: false,
    member,
    reason: `${member}: ${reason}`
  } as const;
}

// What a layer is painted from, beside what a mask's reader makes of it.
interface LayerImage {
  readonly file: ImageFile | null;
  readonly conic: ConicSpec | null;
  readonly text: string;
}

function layerImage(text: string) {
  const file = imageFileOf(text);
  const isFile = file !== null;
  if (isFile) {
    return {
      file,
      conic: null,
      text: `url(${JSON.stringify(file.url)})`
    } satisfies LayerImage;
  }

  const result = parseGradient(text);
  if (!result.isValid) {
    return fail(result.reason);
  }

  const { gradient } = result;
  const isConic = gradient.kind === GradientSpecKind.CONIC;
  return {
    file: null,
    conic: isConic ? gradient.spec : null,
    text: isConic ? PLACEHOLDER : text
  } satisfies LayerImage;
}

// One coordinate of a position: a side or a length, or a side with a distance from it.
function coordinateText({ text, isAcross }: {
  text: string;
  isAcross: boolean;
}) {
  const words = splitWords(text);
  const isFull = words.length === POSITION_WORDS;
  const other = isAcross ? ["top", ...isFull ? [START] : []] : ["left", ...isFull ? [START] : []];
  const place = positionOf(isAcross ? [...words, ...other] : [...other, ...words]);
  return place === null ? null : lengthText(isAcross ? place.x : place.y);
}

function lengthText({ percent, pixels }: {
  percent: number;
  pixels: number;
}) {
  return `calc(${percent}% + ${pixels}px)`;
}

// The two coordinates of every layer as one list of positions; a shorter list repeats.
function positionList(values: ReadonlyMap<string, string>) {
  const across = splitCommas(values.get(BackgroundLonghand.POSITION_X) ?? START);
  const down = splitCommas(values.get(BackgroundLonghand.POSITION_Y) ?? START);
  const texts = Array.from({ length: Math.max(across.length, down.length) }, (_, i) => [
    coordinateText({
      text: across[i % across.length] ?? START,
      isAcross: true
    }),
    coordinateText({
      text: down[i % down.length] ?? START,
      isAcross: false
    })
  ]);
  const isReadable = texts.every(([x, y]) => x !== null && y !== null);
  return isReadable ? texts.map(pair => pair.join(" ")).join(LIST_SEPARATOR) : null;
}

function blendsOf(values: ReadonlyMap<string, string>) {
  const blends = splitCommas(values.get(BackgroundLonghand.BLEND) ?? NORMAL).map(blend => blend.toLowerCase());
  const unknown = blends.find(blend => blend !== NORMAL && !BLEND_MODES.has(blend));
  return unknown === undefined ? blends : fail(`expected normal, ${[...BLEND_MODES].join(", ")}, found "${unknown}"`);
}

// A gradient fills the box it is placed in, however the image of a file would be fitted.
function conicSize(size: BackgroundLayer["size"]) {
  const whole = {
    percent: 100,
    pixels: 0
  };
  return typeof size === "object" ? {
    width: size.width ?? whole,
    height: size.height ?? whole
  } : {
    width: whole,
    height: whole
  };
}

function withImage({ layer, image }: {
  layer: BackgroundLayer;
  image: LayerImage | undefined;
}) {
  const { conic = null, file = null } = image ?? {};
  const isConic = conic !== null;
  if (isConic) {
    return {
      ...layer,
      source: {
        kind: GradientSpecKind.CONIC,
        spec: conic
      },
      size: conicSize(layer.size)
    } satisfies BackgroundLayer;
  }

  const isDense = file !== null && file.density !== 1;
  return isDense ? {
    ...layer,
    density: file.density
  } satisfies BackgroundLayer : layer;
}

/** The images of a background in the order they are written, without the ones that are `none`. */
export function writtenImages(value: string) {
  return splitCommas(value).filter(image => image.toLowerCase() !== NONE);
}

/**
 * The layers the longhands of `background` say, from their values by name: one
 * per image, the first on top. What cannot be read says which longhand and why.
 */
export function backgroundLayersOf(values: ReadonlyMap<string, string>) {
  const texts = splitCommas(values.get(BackgroundLonghand.IMAGE) ?? NONE);
  const images = texts.map(text => (text.toLowerCase() === NONE ? null : layerImage(text)));
  const failed = images.find(image => image !== null && isFailure(image));
  const isUnreadable = failed !== undefined && failed !== null && isFailure(failed);
  if (isUnreadable) {
    return refused({
      member: BackgroundLonghand.IMAGE,
      reason: failed.reason
    });
  }

  const position = positionList(values);
  const isMisplaced = position === null;
  if (isMisplaced) {
    return refused({
      member: values.has(BackgroundLonghand.POSITION_X) ? BackgroundLonghand.POSITION_X : BackgroundLonghand.POSITION_Y,
      reason: "expected a side (left, top, center...), a percentage or px, or a side with a distance from it"
    });
  }

  const blends = blendsOf(values);
  if (isFailure(blends)) {
    return refused({
      member: BackgroundLonghand.BLEND,
      reason: blends.reason
    });
  }

  const read = images.map(image => (image !== null && "text" in image ? image : undefined));
  // An image that is none keeps its place in the lists, so it is drawn as an empty file until it is dropped
  const result = maskLayersOf(
                   new Map<string, string>([
    [MaskLonghand.IMAGE, read.map(image => image?.text ?? PLACEHOLDER).join(LIST_SEPARATOR)],
    [MaskLonghand.POSITION, position],
    [MaskLonghand.ORIGIN, PADDING_BOX],
    ...[...MASK_NAMES].flatMap(([longhand, name]) => {
      const value = values.get(longhand);
      return value === undefined ? [] : [[name, value] as const];
    })
  ])
                 );
  if (!result.isValid) {
    return refused({
      member: [...MASK_NAMES].find(([, name]) => name === result.member)?.[0] ?? BackgroundLonghand.IMAGE,
      reason: result.reason
    });
  }

  const layers = result.layers.flatMap((layer, i) => {
    const image = read[i];
    const isDropped = image === undefined;
    if (isDropped) {
      return [];
    }

    const blend = blends[i % blends.length] ?? NORMAL;
    return [{
      ...withImage({
        layer,
        image
      }),
      ...blend !== NORMAL && {
         blend 
      }
    } satisfies BackgroundLayer];
  });
  return {
    isValid: true,
    layers,
    warnings: result.warnings
  } as const;
}

/** The first file of the layers that is an SVG, which only a brush of its own draws. */
export function svgFileIn(layers: readonly BackgroundLayer[]) {
  return layers.map(({ source }) => (source.kind === "image" ? source.url : "")).find(isSvgFile);
}
