import { matchingParenthesis, splitCommas, splitWords } from "#src/css/parse/syntax/split.js";
import { RESOLUTION_UNITS } from "#src/css/media/query.js";
import { parseNumber } from "#src/css/parse/math/values.js";

// The images of `background-image` that are files: `url()`, and `image-set()`
// that offers one file in several resolutions.

const URL_VALUE = /^url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s][^)]*?))\s*\)$/iu;
const STRING_VALUE = /^(["'])(.*)\1$/su;
const IMAGE_SET = /^(?:-webkit-)?image-set\((.*)\)$/isu;
const TYPE = /^type\(\s*["']?([^"')]*)["']?\s*\)$/iu;
const RESOLUTION = /^(\d*\.?\d+)(x|dppx|dpi|dpcm)$/iu;
// The media types Windows decodes, or draws itself for SVG.
const IMAGE_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/bmp",
  "image/webp",
  "image/avif",
  "image/tiff",
  "image/x-icon",
  "image/svg+xml"
]);
const SVG_FILE = /\.svg(?:[?#]|$)|^data:image\/svg/iu;
const DATA = /^data:/iu;
const OPAQUE_FILE = /\.jpe?g(?:[?#]|$)/iu;
const ABSOLUTE = /^(?:[a-z][a-z\d+.-]*:|[\\/]{1,2})/iu;

/** An image file and how many of its pixels make a px. */
export interface ImageFile {
  readonly url: string;
  readonly density: number;
}

/** The address of a `url()`, or null for anything else. */
function urlOf(text: string) {
  return URL_VALUE.exec(text.trim())?.slice(1).find(group => group !== undefined) ?? null;
}

// One option of an image-set: a file, how dense it is and whether Windows reads its type.
function optionOf(text: string) {
  const [image = "", ...hints] = splitWords(text);
  const url = urlOf(image) ?? STRING_VALUE.exec(image)?.[2] ?? null;
  const resolutions = hints.map(hint => RESOLUTION.exec(hint)).filter(match => match !== null);
  const types = hints.map(hint => TYPE.exec(hint)?.[1]?.trim().toLowerCase()).filter(type => type !== undefined);
  const [, amount = "1", unit = "x"] = resolutions[0] ?? [];
  const density = (parseNumber(amount) ?? 1) * (RESOLUTION_UNITS.get(unit.toLowerCase()) ?? 1);
  const isUnreadable = url === null || resolutions.length + types.length !== hints.length || resolutions.length > 1 || density <= 0;
  return isUnreadable ? null : {
    url,
    density,
    isReadable: types.every(type => IMAGE_TYPES.has(type))
  };
}

/**
 * The file an `image-set()` gives: the densest one Windows can read, which is
 * sharp on every screen and is drawn at the size it says. Null for anything
 * else, or for a set with no such file.
 */
export function imageSetFile(text: string) {
  const body = IMAGE_SET.exec(text.trim())?.[1];
  const isOther = body === undefined;
  if (isOther) {
    return null;
  }

  const options = splitCommas(body).map(optionOf);
  const isUnreadable = options.includes(null);
  const [best] = options.filter(option => option?.isReadable === true).toSorted((first, second) => (second?.density ?? 0) - (first?.density ?? 0));
  return isUnreadable || best === undefined || best === null ? null : {
    url: best.url,
    density: best.density
  } satisfies ImageFile;
}

/** Whether a text is an `image-set()`. */
export function isImageSet(text: string) {
  return IMAGE_SET.test(text.trim());
}

/** The file of a `url()` or an `image-set()`; null for any other image. */
export function imageFileOf(text: string) {
  const url = urlOf(text);
  return url === null ? imageSetFile(text) : {
    url,
    density: 1
  } satisfies ImageFile;
}

/** Whether a file is an SVG, which WinUI draws and Win2D's bitmaps do not. */
export function isSvgFile(url: string) {
  return SVG_FILE.test(url);
}

/** Whether a file has no transparency, by its name. */
export function isOpaqueFile(url: string) {
  return OPAQUE_FILE.test(url);
}

/** Whether an address holds the image itself. */
export function isDataAddress(url: string) {
  return DATA.test(url);
}

/** Whether an address says where the file is by itself, wherever the stylesheet is. */
export function isAbsoluteAddress(url: string) {
  return ABSOLUTE.test(url);
}

const URL_CALL = /(?<![\w-])url\(/giu;

/** A value with the address of each `url()` in it through a function. */
export function mapUrls({ value, map }: {
  value: string;
  map(url: string): string;
}) {
  let result = "";
  let index = 0;
  for (const match of value.matchAll(URL_CALL)) {
    const end = matchingParenthesis({
      text: value,
      open: match.index + match[0].length - 1
    }) + 1;
    const url = urlOf(value.slice(match.index, end));
    const isRead = url !== null && match.index >= index;
    if (isRead) {
      result += `${value.slice(index, match.index)}url(${JSON.stringify(map(url))})`;
      index = end;
    }
  }

  return result + value.slice(index);
}
