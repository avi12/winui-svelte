import { ALTERNATES, DEFAULTS, KERNING, LIGATURES, NONE_KEYWORD, NORMAL, NORMAL_KEYWORD, TAG_LENGTH, TYPOGRAPHY_KEYWORDS, typographyFeatures } from "./typography-tables.ts";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import type { Setting, TypographyFeature, TypographyKeywords } from "./typography-tables.ts";
import { parseNumber, splitCommas, splitWords } from "#src/css/parse/math/values.js";
import type { ExpansionInput, GroupInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { setter } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";

export { TYPOGRAPHY_KEYWORDS, typographyFeatures, type TypographyKeywords } from "./typography-tables.ts";

// The OpenType side of CSS fonts, lowered onto WinUI's Typography attached
// properties (Typography.Capitals, Typography.StylisticSet1...): the
// font-variant-* keywords, font-kerning and font-feature-settings tags.

const OWNER = "Typography";

const SHORTHAND = "font-variant";

const FEATURE_SETTINGS = "font-feature-settings";

const OPTICAL_SIZING = "font-optical-sizing";

const FUNCTIONAL_VALUE = /^[\w-]+\(/u;

const NUMBERED = "=";

const QUOTED = /^(["'])(.*)\1$/u;

/** The members the typography group lowers, and its shorthand: a sheet that uses one opts in. */
export const TYPOGRAPHY_MEMBERS = [...TYPOGRAPHY_KEYWORDS.keys(), FEATURE_SETTINGS, OPTICAL_SIZING, SHORTHAND];

// A setting and whether it only puts a default back (a `normal`), which any other setting overrides.
interface Chosen {
  value: string;
  isDefault: boolean;
  member: string;
}

type Choices = Map<string, Chosen>;

function choose({ choices, property, chosen, reader }: {
  choices: Choices;
  property: string;
  chosen: Chosen;
  reader: Reader;
}) {
  const earlier = choices.get(property);
  const isFirst = earlier === undefined || earlier.isDefault;
  if (isFirst) {
    choices.set(property, chosen);
    return;
  }

  const isConflict = !chosen.isDefault && earlier.value !== chosen.value;
  if (isConflict) {
    reader.error(`${reader.declaration.property}: ${earlier.member} already sets ${OWNER}.${property} to ${earlier.value}, and WinUI holds one value`);
  }
}

function defaultsOf(spec: TypographyKeywords) {
  const properties = new Set([...spec.keywords.values()].flatMap(settings => settings.map(([property]) => property)));
  return [...properties].map(property => [property, DEFAULTS.get(property) ?? NORMAL] as const);
}

// `ss06=1`: what the build writes for a name of `@font-feature-values`, a tag and its number.
function numberedAlternate(word: string) {
  const [tag = "", number] = word.split(NUMBERED);
  const feature = number === undefined ? undefined : typographyFeatures().get(tag);
  return feature === undefined ? undefined : [[feature.property, feature.on ?? number ?? ""]] satisfies Setting[];
}

function settingsOfWords({ reader, spec }: {
  reader: Reader;
  spec: TypographyKeywords;
}) {
  const words = reader.words.map(word => word.toLowerCase());
  const [first = ""] = words;
  const isNormal = words.length === 1 && spec.normalWords.includes(first);
  if (isNormal) {
    return {
      isDefault: true,
      settings: defaultsOf(spec)
    };
  }

  const settings: Setting[] = [];
  for (const word of words) {
    const found = spec.keywords.get(word) ?? numberedAlternate(word);
    if (!found) {
      const hasHint = FUNCTIONAL_VALUE.test(word) && spec.hint !== undefined;
      reader.expectedToken({
        what: `${[...spec.normalWords, ...spec.keywords.keys()].join(", ")}${hasHint ? `; ${spec.hint}` : ""}`,
        token: word
      });
      return null;
    }

    const isRepeated = found.some(([property]) => settings.some(([earlier]) => earlier === property));
    if (isRepeated) {
      reader.error(`${reader.declaration.property}: "${word}" sets what another word of the value already sets`);
      return null;
    }

    settings.push(...found);
  }

  return {
    isDefault: false,
    settings
  };
}

function featureValue({ reader, word = "on" }: {
  reader: Reader;
  word?: string;
}) {
  const lower = word.toLowerCase();
  const isOn = lower === "on";
  if (isOn) {
    return 1;
  }

  const isOff = lower === "off";
  if (isOff) {
    return 0;
  }

  const count = parseNumber(lower);
  const isCount = count !== null && Number.isInteger(count) && count >= 0;
  if (isCount) {
    return count;
  }

  return reader.expectedToken({
    what: "on, off or a whole number",
    token: word
  });
}

function featureSetting({ reader, entry, features }: {
  reader: Reader;
  entry: string;
  features: ReadonlyMap<string, TypographyFeature>;
}) {
  const [quoted = "", word, ...rest] = splitWords(entry);
  const tag = quoted.replace(QUOTED, "$2");
  const isTag = tag !== quoted && tag.length === TAG_LENGTH && rest.length === 0;
  if (!isTag) {
    return reader.expectedToken({
      what: "a quoted four-letter tag and an optional value (\"ss01\" on, \"salt\" 2)",
      token: entry
    });
  }

  const feature = features.get(tag);
  if (!feature) {
    return reader.error(`${FEATURE_SETTINGS}: WinUI's Typography has no property for the OpenType feature "${tag}"; it sets ${[...features.keys()].join(", ")}`);
  }

  const value = featureValue({
    reader,
    ...word !== undefined && {
      word
    }
  });
  const isMissing = value === null;
  if (isMissing) {
    return null;
  }

  const { property, on, off = NORMAL } = feature;
  const isCount = on === undefined;
  if (isCount) {
    return [property, String(value)] as const;
  }

  const isOn = value > 0;
  return [property, isOn ? on : off] as const;
}

// font-feature-settings applies after the font-variant properties, as in CSS:
// where both set a property, the feature wins.
function applyFeatures({ choices, reader }: {
  choices: Choices;
  reader: Reader;
}) {
  const isNormal = reader.declaration.value.trim().toLowerCase() === NORMAL_KEYWORD;
  if (isNormal) {
    return;
  }

  const features = typographyFeatures();
  for (const entry of splitCommas(reader.declaration.value)) {
    const setting = featureSetting({
      reader,
      entry,
      features
    });
    if (setting) {
      choices.set(setting[0], {
        value: setting[1],
        isDefault: false,
        member: FEATURE_SETTINGS
      });
    }
  }
}

// DirectWrite applies a variable font's optical size axis from the font size by itself, with no switch to turn it off.
function checkOpticalSizing(reader: Reader) {
  const word = reader.single();
  const isAuto = word === null || word.toLowerCase() === "auto";
  if (!isAuto) {
    reader.expectedToken({
      what: "auto (WinUI applies a variable font's optical size from the font size, and nothing turns it off)",
      token: word
    });
  }
}

function lowerTypography(input: GroupInput) {
  const choices: Choices = new Map();
  for (const [member, spec] of TYPOGRAPHY_KEYWORDS) {
    const reader = input.readers.get(member);
    const found = reader && settingsOfWords({
      reader,
      spec
    });
    const isUsable = reader !== undefined && found !== null && found !== undefined;
    if (!isUsable) {
      continue;
    }

    for (const [property, value] of found.settings) {
      choose({
        choices,
        property,
        chosen: {
          value,
          isDefault: found.isDefault,
          member
        },
        reader
      });
    }
  }

  const features = input.readers.get(FEATURE_SETTINGS);
  if (features) {
    applyFeatures({
      choices,
      reader: features
    });
  }

  const opticalSizing = input.readers.get(OPTICAL_SIZING);
  if (opticalSizing) {
    checkOpticalSizing(opticalSizing);
  }

  return [...choices].map(([property, { value }]) => setter({
    property: `${OWNER}.${property}`,
    value
  }));
}

const VARIANT_LONGHANDS = [...TYPOGRAPHY_KEYWORDS.keys()].filter(member => member !== KERNING);

// The longhand of `font-variant` a word belongs to, by the keywords each takes.
function longhandOf(word: string) {
  const isAlternate = FUNCTIONAL_VALUE.test(word) || word.includes(NUMBERED);
  if (isAlternate) {
    return ALTERNATES;
  }

  return VARIANT_LONGHANDS.find(member => TYPOGRAPHY_KEYWORDS.get(member)?.keywords.has(word));
}

// `font-variant`: each word to the longhand that takes it; the longhands it does not name go back to normal.
function expandVariant({ declaration, reader }: ExpansionInput) {
  const words = reader.words.map(word => word.toLowerCase());
  const isNone = words.length === 1 && words[0] === NONE_KEYWORD;
  const isNormal = words.length === 1 && words[0] === NORMAL_KEYWORD;
  const byLonghand = new Map<string, string[]>(VARIANT_LONGHANDS.map(member => [member, []]));
  const isListed = !isNone && !isNormal;
  for (const word of isListed ? words : []) {
    const member = longhandOf(word);
    const listed = member === undefined ? undefined : byLonghand.get(member);
    if (!listed) {
      reader.expectedToken({
        what: "normal, none, or keywords of font-variant-caps, -numeric, -ligatures, -position, -alternates and -east-asian",
        token: word
      });
      return [];
    }

    listed.push(word);
  }

  return [...byLonghand].map(([member, listed]) => longhand({
    declaration,
    property: member,
    value: variantValue({
      listed,
      isNone: member === LIGATURES && isNone
    })
  }));
}

function variantValue({ listed, isNone }: {
  listed: readonly string[];
  isNone: boolean;
}) {
  if (isNone) {
    return NONE_KEYWORD;
  }

  return listed.length === 0 ? NORMAL_KEYWORD : listed.join(" ");
}

/**
 * The group of the OpenType font properties: `font-variant-*`, `font-kerning`,
 * `font-feature-settings` and `font-optical-sizing`.
 */
export function typographyGroups() {
  return [{
    members: [...TYPOGRAPHY_KEYWORDS.keys(), FEATURE_SETTINGS, OPTICAL_SIZING],
    lower: lowerTypography,
    shorthands: new Map([[SHORTHAND, expandVariant]])
  } satisfies PropertyGroup];
}
