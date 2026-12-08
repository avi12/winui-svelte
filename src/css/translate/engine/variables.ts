import { XAML_NAMESPACES } from "./cascade.ts";
import { ColorScheme } from "#src/css/translate/types.js";
import type { ResourceEntry } from "#src/css/translate/types.js";
import { parseColor } from "#src/css/parse/color/colors.js";
import { parseLength, parseNumber, parseVariable } from "#src/css/parse/math/values.js";
import type { ResourceCatalogue } from "#src/css/runtime/sheets/resources.js";
import { ResourceKind, resourceNameOf } from "#src/css/runtime/sheets/resources.js";

/** Where a variable colour comes from. */
const VariableValueKind = {
  LITERAL: "literal",
  RESOURCE: "resource"
} as const;

/** Where a variable colour comes from. */
type VariableValueKind = (typeof VariableValueKind)[keyof typeof VariableValueKind];


/** One custom property declaration, with the color scheme block it was written in. */
export interface Variable {
  name: string;
  value: string;
  scheme: ColorScheme;
}

const THEMES = [ColorScheme.LIGHT, ColorScheme.DARK, ColorScheme.HIGH_CONTRAST];

/** A resource a custom property defines, with the kind WinUI gives it. */
export interface VariableEntry extends ResourceEntry {
  kind: ResourceKind;
}

function entryFor({ scheme, key, xaml, kind }: {
  scheme: ColorScheme;
  key: string;
  xaml: string;
  kind: ResourceKind;
}) {
  return {
    scheme,
    key,
    xaml,
    kind
  } satisfies VariableEntry;
}

/**
 * A color value: written out (`#FF0000`), or a color resource WinUI keeps
 * current as the theme changes (`SystemColorWindowTextColor`,
 * `SystemAccentColor`).
 */
type ColorValue =
  | {
    kind: typeof VariableValueKind.LITERAL;
    color: string;
  }
  | {
    kind: typeof VariableValueKind.RESOURCE;
    key: string;
  };

// CSS's system colors, as the contrast theme colors WinUI names them.
const SYSTEM_COLOR_KEYWORDS = new Map([
  ["canvas", "SystemColorWindowColor"],
  ["canvastext", "SystemColorWindowTextColor"],
  ["buttonface", "SystemColorButtonFaceColor"],
  ["buttontext", "SystemColorButtonTextColor"],
  ["graytext", "SystemColorGrayTextColor"],
  ["highlight", "SystemColorHighlightColor"],
  ["highlighttext", "SystemColorHighlightTextColor"],
  ["linktext", "SystemColorHotlightColor"]
]);

// `var(--system-accent-color)` (any Color resource WinUI defines) or a CSS
// system color such as CanvasText.
function colorResourceKey({ value, catalogue }: {
  value: string;
  catalogue: ResourceCatalogue;
}) {
  const fromKeyword = SYSTEM_COLOR_KEYWORDS.get(value.toLowerCase());
  const hasKeyword = fromKeyword !== undefined;
  if (hasKeyword) {
    return fromKeyword;
  }

  const reference = parseVariable(value);
  const isReferenceMissing = reference === null;
  if (isReferenceMissing) {
    return null;
  }

  const key = catalogue.keyOf(resourceNameOf(reference.name));
  const isColorResource = key !== undefined && catalogue.kindOf(key) === ResourceKind.COLOR;
  return isColorResource ? key : null;
}

function brushColor(value: ColorValue) {
  return value.kind === VariableValueKind.RESOURCE ? `{ThemeResource ${value.key}}` : value.color;
}

// WinUI's templates read these as brushes, so a known brush (or an alias, which
// stands for one in generic.xaml) takes a SolidColorBrush and no Color beside it.
function colorEntries({ variable, key, known, value }: {
  variable: Variable;
  key: string;
  known: ResourceKind | undefined;
  value: ColorValue;
}) {
  const { scheme } = variable;
  const isBrush = known === ResourceKind.BRUSH || known === ResourceKind.ALIAS;
  if (isBrush) {
    return [entryFor({
      scheme,
      key,
      xaml: `<SolidColorBrush x:Key="${key}" Color="${brushColor(value)}"/>`,
      kind: ResourceKind.BRUSH
    })];
  }

  const colorXaml = value.kind === VariableValueKind.RESOURCE ? `<StaticResource x:Key="${key}" ResourceKey="${value.key}"/>` : `<Color x:Key="${key}">${value.color}</Color>`;
  const brushSource = value.kind === VariableValueKind.RESOURCE ? brushColor(value) : `{StaticResource ${key}}`;
  return [
    entryFor({
      scheme,
      key,
      xaml: colorXaml,
      kind: ResourceKind.COLOR
    }),
    entryFor({
      scheme,
      key: `${key}Brush`,
      xaml: `<SolidColorBrush x:Key="${key}Brush" Color="${brushSource}"/>`,
      kind: ResourceKind.BRUSH
    })
  ];
}

const LENGTH_ELEMENTS = new Map<ResourceKind, (key: string, length: number) => string>([
  [ResourceKind.THICKNESS, (key, length) => `<Thickness x:Key="${key}">${length},${length},${length},${length}</Thickness>`],
  [ResourceKind.CORNER_RADIUS, (key, length) => `<CornerRadius x:Key="${key}">${length}</CornerRadius>`]
]);

function lengthEntries({ variable, key, known, length }: {
  variable: Variable;
  key: string;
  known: ResourceKind | undefined;
  length: number;
}) {
  const { scheme } = variable;
  const element = known === undefined ? undefined : LENGTH_ELEMENTS.get(known);
  const hasElement = element !== undefined;
  if (hasElement) {
    return [entryFor({
      scheme,
      key,
      xaml: element(key, length),
      kind: known ?? ResourceKind.DOUBLE
    })];
  }

  return [entryFor({
    scheme,
    key,
    xaml: `<x:Double x:Key="${key}">${length}</x:Double>`,
    kind: ResourceKind.DOUBLE
  })];
}

const LENGTH_KINDS: ReadonlySet<ResourceKind | undefined> = new Set([
  undefined,
  ResourceKind.ALIAS,
  ResourceKind.DOUBLE,
  ResourceKind.THICKNESS,
  ResourceKind.CORNER_RADIUS
]);
const COLOR_KINDS: ReadonlySet<ResourceKind | undefined> = new Set([
  undefined,
  ResourceKind.ALIAS,
  ResourceKind.BRUSH,
  ResourceKind.COLOR
]);

function colorValueOf({ text, catalogue }: {
  text: string;
  catalogue: ResourceCatalogue;
}) {
  const resource = colorResourceKey({
    value: text,
    catalogue
  });
  const isResource = resource !== null;
  if (isResource) {
    return {
      kind: VariableValueKind.RESOURCE,
      key: resource
    } as const;
  }

  const color = parseColor(text);
  return color === null ? null : {
    kind: VariableValueKind.LITERAL,
    color
  } as const;
}

const MAXIMUM_REFERENCE_DEPTH = 8;

/**
 * The value each custom property has in `scheme`: its default one, replaced by
 * the one written for that scheme. A default property that reads a themed one
 * so resolves per theme, rather than to whichever the sheet declared last.
 */
function valuesIn({ declared, scheme }: {
  declared: readonly Variable[];
  scheme: ColorScheme;
}) {
  const values = new Map<string, string>();
  for (const pass of [ColorScheme.DEFAULT, scheme]) {
    for (const variable of declared) {
      const isInPass = variable.scheme === pass;
      if (isInPass) {
        values.set(variable.name, variable.value);
      }
    }
  }

  return values;
}

/**
 * A value that is `var(--name)` of a custom property the sheet declares, as
 * that property's own value (and so on, up to a few levels); any other value
 * as it is. A reference to a WinUI resource is left for the entries to make a
 * resource reference of, and a loop is left as it is, which no color or
 * length parses.
 */
function resolveDeclaredReference({ value, declared }: {
  value: string;
  declared: ReadonlyMap<string, string>;
}) {
  let current = value;
  for (let depth = 0; depth < MAXIMUM_REFERENCE_DEPTH; depth++) {
    const reference = parseVariable(current);
    const next = reference === null ? undefined : declared.get(reference.name);
    const isDeclared = next !== undefined;
    if (!isDeclared) {
      return current;
    }

    current = next;
  }

  return current;
}

/**
 * The resources a custom property defines. A key WinUI defines keeps WinUI's
 * spelling and kind (`--button-background-pointer-over` is a Brush, so it gets
 * a SolidColorBrush: a template that reads a brush gets no Color); any other is
 * a Color with a Brush of the same name plus `Brush`, or a Double.
 */
export function variableEntries({ variable, catalogue, declared, reportProblem }: {
  variable: Variable;
  catalogue: ResourceCatalogue;
  /** The custom properties the sheet declares, with their schemes: `var()` of one stands for its value in the same theme. */
  declared: readonly Variable[];
  reportProblem(message: string): void;
}) {
  const name = resourceNameOf(variable.name);
  const key = catalogue.keyOf(name) ?? name;
  const valueIn = new Map([...THEMES, variable.scheme].map(scheme => [scheme, resolveDeclaredReference({
    value: variable.value,
    declared: valuesIn({
      declared,
      scheme
    })
  })] as const));
  const isThemed = variable.scheme === ColorScheme.DEFAULT && new Set(THEMES.map(scheme => valueIn.get(scheme))).size > 1;
  const schemes = isThemed ? THEMES : [variable.scheme];
  const reported = new Set<string>();
  return schemes.flatMap(scheme => entriesForKey({
    variable: {
      ...variable,
      scheme,
      value: valueIn.get(scheme) ?? variable.value
    },
    key,
    catalogue,
    reportProblem(message) {
      const isNew = !reported.has(message);
      reported.add(message);

      if (isNew) {
        reportProblem(message);
      }
    }
  }));
}

/**
 * The resources of a value under a key that is already spelled as WinUI spells
 * it: what `variableEntries` does once it has turned a custom property into a
 * key, and what a record of resources (the `resources` prop) starts from.
 */
export function entriesForKey({ variable, key, catalogue, reportProblem }: {
  variable: Variable;
  key: string;
  catalogue: ResourceCatalogue;
  reportProblem(message: string): void;
}) {
  const known = catalogue.kindOf(key);
  const value = colorValueOf({
    text: variable.value,
    catalogue
  });
  const hasColor = value !== null;
  const isColorKind = hasColor && COLOR_KINDS.has(known);
  if (isColorKind) {
    return colorEntries({
      variable,
      key,
      known,
      value
    });
  }

  const length = parseLength(variable.value) ?? parseNumber(variable.value);
  const hasLength = length !== null;
  const isLengthKind = hasLength && LENGTH_KINDS.has(known);
  if (isLengthKind) {
    return lengthEntries({
      variable,
      key,
      known,
      length
    });
  }

  const isMismatch = (hasColor || hasLength) && known !== undefined;
  if (isMismatch) {
    reportProblem(`${variable.name}: ${key} is a WinUI ${known} resource, and "${variable.value}" cannot be one`);
    return [];
  }

  reportProblem(`${variable.name}: expected a color or a length in px, found "${variable.value}"`);
  return [];
}

/**
 * The aliases of WinUI's own dictionaries for the keys `entries` define, each
 * as a `StaticResource` of the same scheme that points at the key. WinUI binds
 * `ToggleSwitchFillOn` to `AccentFillColorDefaultBrush` when it loads its
 * dictionary, so a new `AccentFillColorDefaultBrush` in the app's dictionary
 * does not reach the toggle; its own alias to the new one does. Put these
 * after the entries (a `StaticResource` names a key defined above it); an
 * alias the sheet sets itself is left out, so the sheet's own wins.
 */
export function aliasEntries({ entries, catalogue }: {
  entries: readonly ResourceEntry[];
  catalogue: ResourceCatalogue;
}) {
  const own = new Set(entries.map(entry => `${entry.scheme}:${entry.key}`));
  return entries.flatMap(entry => catalogue.aliasesOf(entry.key).map(alias => ({
    scheme: entry.scheme,
    key: alias,
    xaml: `<StaticResource x:Key="${alias}" ResourceKey="${entry.key}"/>`
  } satisfies ResourceEntry))).filter(alias => !own.has(`${alias.scheme}:${alias.key}`));
}


// A key's xaml per scheme: a later entry of the same scheme and key replaces an earlier one.
function xamlByScheme(entries: readonly ResourceEntry[]) {
  const byScheme = new Map<ColorScheme, Map<string, string>>();
  for (const entry of entries) {
    const forScheme = byScheme.get(entry.scheme) ?? new Map<string, string>();
    forScheme.set(entry.key, entry.xaml);
    byScheme.set(entry.scheme, forScheme);
  }

  return byScheme;
}

/**
 * The XAML of a ResourceDictionary holding `entries` in the theme dictionaries
 * of their schemes. Entries for the default scheme alone make a "Default"
 * dictionary. Once any entry names a theme, WinUI's advice holds (a "Default"
 * beside a "HighContrast" lets the light and dark parts of an app change each
 * other's brushes): there are explicit "Light", "Dark" and "HighContrast"
 * dictionaries, each the default entries with its own over them. A lookup that
 * finds no dictionary for the theme in use (high contrast, say) would fail.
 */
export function resourceDictionaryXaml(entries: readonly ResourceEntry[]) {
  const byScheme = xamlByScheme(entries);
  const defaults = byScheme.get(ColorScheme.DEFAULT) ?? new Map<string, string>();
  const isDefaultOnly = byScheme.size === 1 && byScheme.has(ColorScheme.DEFAULT);
  const schemes = isDefaultOnly ? [ColorScheme.DEFAULT] : THEMES;
  const dictionaries = schemes.flatMap(scheme => {
    const merged = new Map([...defaults, ...byScheme.get(scheme) ?? []]);
    const isEmpty = merged.size === 0;
    if (isEmpty) {
      return [];
    }

    return [`<ResourceDictionary x:Key="${scheme}">\n${[...merged.values()].join("\n")}\n</ResourceDictionary>`];
  });
  return `<ResourceDictionary ${XAML_NAMESPACES}>\n<ResourceDictionary.ThemeDictionaries>\n${dictionaries.join("\n")}\n</ResourceDictionary.ThemeDictionaries>\n</ResourceDictionary>`;
}
