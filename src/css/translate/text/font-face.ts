import { type Severity, SEVERITY_ERROR } from "#src/css/translate/types.js";
import type { Declaration, FontFaceRule } from "#src/css/translate/types.js";
import { splitCommas, splitWords } from "#src/css/parse/syntax/split.js";

// `@font-face`: the family name and the font file a style sheet ships. WinUI
// loads a file by the family name inside it, and picks the face (weight,
// style, width) from the file itself.

const FAMILY = "font-family";
const SOURCE = "src";
const URL_VALUE = /^url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s][^)]*?))\s*\)$/iu;
const HINT = /^(?<name>format|tech)\((?<value>[^)]*)\)$/iu;
const EXTENSION = /\.(?<extension>[a-z0-9]+)(?:[?#].*)?$/iu;
const QUOTES = /["']/gu;
const QUOTED_NAME = /^(["'])(.*)\1$/u;
const WEB_SOURCE = /^(?:https?|data|blob):/iu;
const EVERY_CHARACTER = /^u\+0{1,6}-10ffff$/iu;
const WEIGHT = /^(?:auto|(?:normal|bold|\d{1,4})(?:\s+(?:normal|bold|\d{1,4}))?)$/iu;
const STYLE = /^(?:auto|normal|italic|oblique(?:\s+-?[\d.]+deg){0,2})$/iu;
const WIDTH = /^(?:auto|(?:[a-z-]+|[\d.]+%)(?:\s+(?:[a-z-]+|[\d.]+%))?)$/iu;
const DISPLAY = /^(?:auto|block|swap|fallback|optional)$/iu;
const NORMAL = /^normal$/iu;
const SAME_SIZE = /^100%$/u;

// What the window unpacks before WinUI loads the font inside
const PACKED_FORMATS: ReadonlySet<string> = new Set(["woff", "woff2"]);

/** The font formats a window loads, as `format()` and `font-format()` name them. */
export const FONT_FORMATS: ReadonlySet<string> = new Set([
  ...PACKED_FORMATS,
  "opentype",
  "truetype",
  "collection",
  "opentype-variations",
  "truetype-variations"
]);

/** The font technologies WinUI draws, as `tech()` and `font-tech()` name them. */
export const FONT_TECHNOLOGIES: ReadonlySet<string> = new Set([
  "features-opentype",
  "variations",
  "color-colrv0",
  "color-svg",
  "color-sbix",
  "color-cbdt"
]);

// The formats of the files whose name says it; a name that says nothing is tried.
const FORMAT_BY_EXTENSION: ReadonlyMap<string, string> = new Map([
  ["woff", "woff"],
  ["woff2", "woff2"],
  ["eot", "embedded-opentype"],
  ["svg", "svg"]
]);

interface Descriptor {
  /** What WinUI does as it is, being told or not. */
  readonly accepts: RegExp;
  readonly reason: string;
}

const LINE_METRICS = "WinUI takes the metrics of a line from the font file: write line-height on the rule that uses the family";
const ON_THE_RULE = "WinUI sets it on the text, not on a font file: write it on the rule that uses the family";

const DESCRIPTORS: ReadonlyMap<string, Descriptor> = new Map<string, Descriptor>([
  ["font-display", {
    accepts: DISPLAY,
    reason: "write auto, block, swap, fallback or optional"
  }],
  ["font-weight", {
    accepts: WEIGHT,
    reason: "write normal, bold, a weight or two weights (100 900)"
  }],
  ["font-style", {
    accepts: STYLE,
    reason: "write normal, italic or oblique"
  }],
  ["font-stretch", {
    accepts: WIDTH,
    reason: "write a width keyword, a percentage or two of them"
  }],
  ["font-width", {
    accepts: WIDTH,
    reason: "write a width keyword, a percentage or two of them"
  }],
  ["unicode-range", {
    accepts: EVERY_CHARACTER,
    reason: "WinUI draws every character the file has: put the family after the one that draws the others in font-family"
  }],
  ["size-adjust", {
    accepts: SAME_SIZE,
    reason: "WinUI has no scale for a font file: write the font-size that looks right"
  }],
  ["ascent-override", {
    accepts: NORMAL,
    reason: LINE_METRICS
  }],
  ["descent-override", {
    accepts: NORMAL,
    reason: LINE_METRICS
  }],
  ["line-gap-override", {
    accepts: NORMAL,
    reason: LINE_METRICS
  }],
  ["font-feature-settings", {
    accepts: NORMAL,
    reason: ON_THE_RULE
  }],
  ["font-variation-settings", {
    accepts: NORMAL,
    reason: "WinUI moves a variable font's axes by the text's own properties: write font-weight, font-style and font-stretch on the rule that uses the family"
  }],
  ["font-variant", {
    accepts: NORMAL,
    reason: ON_THE_RULE
  }]
]);

/** What reading an `@font-face` found: the rule when it is usable, and what is wrong with it. */
interface FontFaceReading {
  face: FontFaceRule | null;
  problems: {
    severity: Severity;
    message: string;
    at: Declaration["at"];
  }[];
}

function urlOf(locator: string) {
  return URL_VALUE.exec(locator)?.slice(1).find(group => group !== undefined) ?? null;
}

// One entry of `src`: its file, and whether WinUI can load it by what `format()`, `tech()` or the name says.
function sourceOf(entry: string) {
  const [locator = "", ...hints] = splitWords(entry);
  const url = urlOf(locator);
  const isFile = url !== null;
  if (!isFile) {
    return null;
  }

  const told = hints.map(hint => HINT.exec(hint)?.groups ?? {});
  const formats = told.filter(({ name }) => name?.toLowerCase() === "format").map(({ value = "" }) => value.replaceAll(QUOTES, "").trim().toLowerCase());
  const technologies = told.filter(({ name }) => name?.toLowerCase() === "tech").flatMap(({ value = "" }) => splitCommas(value.toLowerCase()));
  const named = FORMAT_BY_EXTENSION.get(EXTENSION.exec(url)?.groups?.["extension"]?.toLowerCase() ?? "");
  const format = (formats.length === 0 ? [named ?? "truetype"] : formats).find(each => FONT_FORMATS.has(each));
  const isFormatKnown = format !== undefined;
  return {
    url,
    isPacked: PACKED_FORMATS.has(format ?? ""),
    isLoadable: isFormatKnown && technologies.every(technology => FONT_TECHNOLOGIES.has(technology))
  };
}

function descriptorProblem({ property, value }: Declaration) {
  const isRead = property === FAMILY || property === SOURCE;
  if (isRead) {
    return null;
  }

  const descriptor = DESCRIPTORS.get(property);
  const isUnknown = descriptor === undefined;
  if (isUnknown) {
    return `@font-face ${property} is not a descriptor of a font face`;
  }

  const isTaken = descriptor.accepts.test(value.trim());
  return isTaken ? null : `@font-face ${property}: ${value} has no WinUI meaning (${descriptor.reason})`;
}

// The file of the first `src` WinUI can load, as a browser takes the first it can; else why there is none.
function chosenSource({ family, value }: {
  family: string;
  value: string;
}) {
  const entries = splitCommas(value).map(sourceOf).filter(entry => entry !== null);
  const [first] = entries;
  const isFileMissing = first === undefined;
  if (isFileMissing) {
    return {
      source: null,
      problem: `@font-face ${family}: src needs a url() of a font file (local() names an installed font, which font-family reaches by its name)`
    };
  }

  const files = entries.filter(({ url }) => !WEB_SOURCE.test(url));
  const file = files.find(({ isLoadable }) => isLoadable);
  const isFound = file !== undefined;
  if (isFound) {
    return {
      source: file.url,
      isPacked: file.isPacked,
      problem: null
    };
  }

  const isRemote = files.length === 0;
  return {
    source: null,
    problem: isRemote
      ? `@font-face ${family}: ${first.url} is not a file; a font is a file next to the app`
      : `@font-face ${family}: a window loads .ttf, .otf, .ttc, .woff and .woff2 files, and ${files[0]?.url ?? ""} is none: convert it, or add a url() of one to src`
  };
}

/**
 * Reads the declarations of an `@font-face`.
 *
 * @param options - The declarations, and where the at-rule starts.
 * @returns The family and the first file of `src` that WinUI loads, with the problems found.
 */
export function readFontFace({ declarations, at }: {
  declarations: readonly Declaration[];
  at: Declaration["at"];
}) {
  const reading: FontFaceReading = {
    face: null,
    problems: declarations.flatMap(declaration => {
      const message = descriptorProblem(declaration);
      return message === null ? [] : [{
        severity: SEVERITY_ERROR,
        message,
        at: declaration.at
      }];
    })
  };
  const familyDeclaration = declarations.find(declaration => declaration.property === FAMILY);
  const sourceDeclaration = declarations.find(declaration => declaration.property === SOURCE);
  const isIncomplete = familyDeclaration === undefined || sourceDeclaration === undefined;
  if (isIncomplete) {
    reading.problems.push({
      severity: SEVERITY_ERROR,
      message: "@font-face needs a font-family and a src",
      at
    });
    return reading;
  }

  const family = familyDeclaration.value.trim().replace(QUOTED_NAME, "$2");
  const { source, isPacked = false, problem } = chosenSource({
    family,
    value: sourceDeclaration.value
  });
  const isUsable = source !== null;
  if (isUsable) {
    reading.face = {
      family,
      source,
      ...isPacked ? { isPacked } : {}
    };
    return reading;
  }

  reading.problems.push({
    severity: SEVERITY_ERROR,
    message: problem,
    at: sourceDeclaration.at
  });
  return reading;
}
