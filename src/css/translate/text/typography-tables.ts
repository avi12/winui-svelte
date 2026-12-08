const TRUE = "True";

const FALSE = "False";

export const NORMAL = "Normal";

export const NORMAL_KEYWORD = "normal";

export const NONE_KEYWORD = "none";

const STYLISTIC_SETS = 20;

export const TAG_LENGTH = 4;

export const KERNING = "font-kerning";

export const LIGATURES = "font-variant-ligatures";

export const ALTERNATES = "font-variant-alternates";

/** A Typography property (without its owner) and the value a keyword or a feature gives it. */
export type Setting = readonly [property: string, value: string];

// The value each property has until something sets it: what `normal` puts back.
export const DEFAULTS = new Map([
  ["Capitals", NORMAL],
  ["NumeralStyle", NORMAL],
  ["NumeralAlignment", NORMAL],
  ["Fraction", NORMAL],
  ["Variants", NORMAL],
  ["SlashedZero", FALSE],
  ["StandardLigatures", TRUE],
  ["ContextualLigatures", TRUE],
  ["DiscretionaryLigatures", FALSE],
  ["HistoricalLigatures", FALSE],
  ["ContextualAlternates", TRUE],
  ["HistoricalForms", FALSE],
  ["EastAsianLanguage", NORMAL],
  ["EastAsianWidths", NORMAL],
  ["Kerning", TRUE]
]);

/** A keyword property of CSS fonts: what each of its keywords sets, and the words that mean `normal`. */
export interface TypographyKeywords {
  keywords: ReadonlyMap<string, readonly Setting[]>;
  /** The words that put back the defaults of every property the keywords set. */
  normalWords: readonly string[];
  /** What to write instead of a value WinUI cannot say, added to the error. */
  hint?: string;
}

function keywordsOf({ entries, normalWords = [NORMAL_KEYWORD], hint }: {
  entries: readonly (readonly [string, readonly Setting[]])[];
  normalWords?: readonly string[];
  hint?: string;
}) {
  return {
    keywords: new Map(entries),
    normalWords,
    ...hint !== undefined && {
      hint
    }
  } satisfies TypographyKeywords;
}

const LIGATURE_PROPERTIES = ["StandardLigatures", "ContextualLigatures", "DiscretionaryLigatures", "HistoricalLigatures", "ContextualAlternates"];

/**
 * The keyword properties, each to the Typography properties its keywords set:
 * the one table the lowering and the editor data read.
 */
export const TYPOGRAPHY_KEYWORDS: ReadonlyMap<string, TypographyKeywords> = new Map([
  ["font-variant-numeric", keywordsOf({
    entries: [
      ["lining-nums", [["NumeralStyle", "Lining"]]],
      ["oldstyle-nums", [["NumeralStyle", "OldStyle"]]],
      ["proportional-nums", [["NumeralAlignment", "Proportional"]]],
      ["tabular-nums", [["NumeralAlignment", "Tabular"]]],
      ["diagonal-fractions", [["Fraction", "Slashed"]]],
      ["stacked-fractions", [["Fraction", "Stacked"]]],
      ["ordinal", [["Variants", "Ordinal"]]],
      ["slashed-zero", [["SlashedZero", TRUE]]]
    ]
  })],
  ["font-variant-caps", keywordsOf({
    entries: [
      ["small-caps", [["Capitals", "SmallCaps"]]],
      ["all-small-caps", [["Capitals", "AllSmallCaps"]]],
      ["petite-caps", [["Capitals", "PetiteCaps"]]],
      ["all-petite-caps", [["Capitals", "AllPetiteCaps"]]],
      ["unicase", [["Capitals", "Unicase"]]],
      ["titling-caps", [["Capitals", "Titling"]]]
    ]
  })],
  ["font-variant-position", keywordsOf({
    entries: [
      ["sub", [["Variants", "Subscript"]]],
      ["super", [["Variants", "Superscript"]]]
    ]
  })],
  [LIGATURES, keywordsOf({
    entries: [
      [NONE_KEYWORD, LIGATURE_PROPERTIES.map(property => [property, FALSE] as const)],
      ["common-ligatures", [["StandardLigatures", TRUE], ["ContextualLigatures", TRUE]]],
      ["no-common-ligatures", [["StandardLigatures", FALSE], ["ContextualLigatures", FALSE]]],
      ["discretionary-ligatures", [["DiscretionaryLigatures", TRUE]]],
      ["no-discretionary-ligatures", [["DiscretionaryLigatures", FALSE]]],
      ["historical-ligatures", [["HistoricalLigatures", TRUE]]],
      ["no-historical-ligatures", [["HistoricalLigatures", FALSE]]],
      ["contextual", [["ContextualAlternates", TRUE]]],
      ["no-contextual", [["ContextualAlternates", FALSE]]]
    ]
  })],
  [ALTERNATES, keywordsOf({
    entries: [["historical-forms", [["HistoricalForms", TRUE]]]],
    hint: "a functional value (stylistic(), styleset(), character-variant(), swash(), ornaments(), annotation()) names an @font-feature-values entry, which WinUI has no counterpart for; write the OpenType feature in font-feature-settings (\"ss02\", \"salt\" 2, \"swsh\" 1)"
  })],
  ["font-variant-east-asian", keywordsOf({
    entries: [
      ["jis78", [["EastAsianLanguage", "Jis78"]]],
      ["jis83", [["EastAsianLanguage", "Jis83"]]],
      ["jis90", [["EastAsianLanguage", "Jis90"]]],
      ["jis04", [["EastAsianLanguage", "Jis04"]]],
      ["simplified", [["EastAsianLanguage", "Simplified"]]],
      ["traditional", [["EastAsianLanguage", "Traditional"]]],
      ["full-width", [["EastAsianWidths", "Full"]]],
      ["proportional-width", [["EastAsianWidths", "Proportional"]]],
      ["ruby", [["Variants", "Ruby"]]]
    ]
  })],
  [KERNING, keywordsOf({
    entries: [[NONE_KEYWORD, [["Kerning", FALSE]]]],
    normalWords: ["auto", NORMAL_KEYWORD]
  })]
]);

/**
 * An OpenType feature WinUI can set: a switch (`on` and `off`), or a count
 * (an alternate's index) when `on` is absent.
 */
export interface TypographyFeature {
  property: string;
  on?: string;
  off?: string;
}

function switchOf(property: string) {
  return {
    property,
    on: TRUE,
    off: FALSE
  };
}

const CHOICES: readonly (readonly [tag: string, property: string, on: string])[] = [
  ["smcp", "Capitals", "SmallCaps"],
  ["c2sc", "Capitals", "AllSmallCaps"],
  ["pcap", "Capitals", "PetiteCaps"],
  ["c2pc", "Capitals", "AllPetiteCaps"],
  ["unic", "Capitals", "Unicase"],
  ["titl", "Capitals", "Titling"],
  ["lnum", "NumeralStyle", "Lining"],
  ["onum", "NumeralStyle", "OldStyle"],
  ["pnum", "NumeralAlignment", "Proportional"],
  ["tnum", "NumeralAlignment", "Tabular"],
  ["frac", "Fraction", "Slashed"],
  ["afrc", "Fraction", "Stacked"],
  ["sups", "Variants", "Superscript"],
  ["subs", "Variants", "Subscript"],
  ["ordn", "Variants", "Ordinal"],
  ["sinf", "Variants", "Inferior"],
  ["ruby", "Variants", "Ruby"],
  ["jp78", "EastAsianLanguage", "Jis78"],
  ["jp83", "EastAsianLanguage", "Jis83"],
  ["jp90", "EastAsianLanguage", "Jis90"],
  ["jp04", "EastAsianLanguage", "Jis04"],
  ["hojo", "EastAsianLanguage", "HojoKanji"],
  ["nlck", "EastAsianLanguage", "NlcKanji"],
  ["smpl", "EastAsianLanguage", "Simplified"],
  ["trad", "EastAsianLanguage", "Traditional"],
  ["tnam", "EastAsianLanguage", "TraditionalNames"],
  ["fwid", "EastAsianWidths", "Full"],
  ["hwid", "EastAsianWidths", "Half"],
  ["pwid", "EastAsianWidths", "Proportional"],
  ["qwid", "EastAsianWidths", "Quarter"],
  ["twid", "EastAsianWidths", "Third"]
];

const SWITCHES: readonly (readonly [tag: string, property: string])[] = [
  ["zero", "SlashedZero"],
  ["liga", "StandardLigatures"],
  ["clig", "ContextualLigatures"],
  ["dlig", "DiscretionaryLigatures"],
  ["hlig", "HistoricalLigatures"],
  ["calt", "ContextualAlternates"],
  ["kern", "Kerning"],
  ["case", "CaseSensitiveForms"],
  ["cpsp", "CapitalSpacing"],
  ["hist", "HistoricalForms"],
  ["mgrk", "MathematicalGreek"],
  ["expt", "EastAsianExpertForms"]
];

const COUNTS: readonly (readonly [tag: string, property: string])[] = [
  ["salt", "StylisticAlternates"],
  ["swsh", "StandardSwashes"],
  ["cswh", "ContextualSwashes"],
  ["nalt", "AnnotationAlternates"]
];

/** The OpenType feature tags `font-feature-settings` takes, each to the Typography property it sets. */
export function typographyFeatures() {
  const stylisticSets = Array.from({ length: STYLISTIC_SETS }, (_, index) => {
    const ordinal = index + 1;
    return [`ss${String(ordinal).padStart(2, "0")}`, switchOf(`StylisticSet${ordinal}`)] as const;
  });
  return new Map<string, TypographyFeature>([
    ...stylisticSets,
    ...CHOICES.map(([tag, property, on]) => [tag, {
      property,
      on,
      off: NORMAL
    }] as const),
    ...SWITCHES.map(([tag, property]) => [tag, switchOf(property)] as const),
    ...COUNTS.map(([tag, property]) => [tag, {
      property
    }] as const)
  ]);
}
