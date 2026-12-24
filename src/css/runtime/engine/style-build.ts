import { DerivedMap } from "#src/runtime/derived-map.js";
import { extraGroups } from "./style-cache.ts";
import { stylesByXaml } from "./style-cache.ts";
import { builtStyles } from "./style-cache.ts";
import type { CssNative } from "./runtime-types.ts";
import { computeDeclarations, resolveBuiltVariable, styleDictionaryXaml, xamlTypeName } from "#src/css/translate/engine/cascade.js";
import type { LowerOptions } from "#src/css/parse/syntax/reader.js";
import { keyframesByName, native, sheetIdOf, warnOnce } from "./sheet-registry.ts";
import { isAlways } from "./state-support.ts";
import type { RankedRule } from "#src/css/translate/engine/cascade.js";
import { type Declaration, SEVERITY_ERROR } from "#src/css/translate/types.js";
import { lowerDeclarations } from "#src/css/translate/properties.js";
import type { LoweredStyle } from "#src/css/translate/properties.js";

/** A Style WinUI loaded, with what it sets. */
export interface LoadedStyle {
  style: object;
  /** What the Style sets, in its order. */
  setters: LoweredStyle["setters"];
}

/** What an element's rules come to: its Style, if they set any property, and what is written on it. */
export interface BuiltStyle {
  style: object | null;
  setters: LoweredStyle["setters"];
  writes: LoweredStyle["writes"];
}

const CACHE_LIMIT = 2000;

// Each Style is loaded in a dictionary of its own, so one key does for all.
const STYLE_RESOURCE_KEY = "css-style";

export const classSeparator = /\s+/u;

// Each element type's Default<Type>Style, or null where WinUI has none.
const defaultStyles = new DerivedMap<string, string | null>();

// WinUI gives a control its Fluent look through an implicit style based on
// Default<Type>Style. A Style set on the control replaces that implicit one, so
// a Style that names no base builds on it: a class adds to the control's look,
// as CSS does, instead of dropping it (a ToggleSwitch lost its MinWidth of 0).
function defaultStyleOf({ currentNative, elementType }: {
  currentNative: CssNative;
  elementType: string;
}) {
  const known = defaultStyles.get(elementType);
  const hasKnown = known !== undefined;
  if (hasKnown) {
    return known;
  }

  const key = `Default${xamlTypeName(elementType)}Style`;
  const found = currentNative.hasApplicationResource(key) ? key : null;
  defaultStyles.set(elementType, found);
  return found;
}

/** What lowering declarations for an element type needs: variables, keyframes and where problems go. */
export function lowerOptions({ elementType, problems }: {
  elementType: string;
  problems: string[];
}) {
  const options: LowerOptions = {
    elementType,
    resolveVariable: resolveBuiltVariable,
    keyframes: {
      find: name => keyframesByName.get(name),
      isComplete: true
    },
    // The build checked every -winui-based-on against WinUI's styles.
    hasStyle: isAlways,
    report({ severity, message, position }) {
      const isError = severity === SEVERITY_ERROR;
      if (isError) {
        problems.push(`${message} (${position.line}:${position.column})`);
      } else {
        warnOnce(message);
      }
    }
  };
  return options;
}

const SCOPE_CLASS = /^svelte-/u;

// A rule as an author wrote it, for an error: the sheet's file and line, the
// selector, and the properties it sets.
function describeRule(ranked: RankedRule) {
  const { rule } = ranked;
  const file = sheetIdOf(ranked.id);
  const line = rule.declarations[0]?.at.line ?? 0;
  const classes = rule.classes.filter(name => !SCOPE_CLASS.test(name)).map(name => `.${name}`);
  const state = rule.state === null ? "" : `:${rule.state}`;
  const selector = `${rule.elementType ?? ""}${classes.join("")}${state}`;
  const properties = rule.declarations.map(declaration => declaration.property).join(", ");
  return `${file}:${line} ${selector || "*"} { ${properties} }`;
}

/** The rules as an author wrote them, for an error. */
export function describeRules(matched: readonly RankedRule[]) {
  return matched.length === 0 ? "its style attribute" : matched.map(describeRule).join("; ");
}

function buildStyle({ elementType, matched, inline }: {
  elementType: string;
  matched: RankedRule[];
  inline: Declaration[];
}) {
  const currentNative = native;
  const isNativeMissing = currentNative === null;
  if (isNativeMissing) {
    throw new Error("installCss has not been called");
  }

  const problems: string[] = [];
  const lowered = lowerDeclarations({
    computed: computeDeclarations({
      matched: matched.map(ranked => ranked.rule),
      inline
    }),
    options: lowerOptions({
      elementType,
      problems
    }),
    extraGroups: [...extraGroups.values()]
  });
  const hasProblems = problems.length > 0;
  if (hasProblems) {
    throw new Error(`<${elementType}> cannot take the style of ${describeRules(matched)}: ${problems.join("; ")}`);
  }

  const isEmpty = lowered.setters.length === 0 && lowered.basedOn === null;
  if (isEmpty) {
    return {
      style: null,
      writes: lowered.writes,
      setters: []
    };
  }

  return {
    ...styleOfLowered({
      currentNative,
      elementType,
      matched,
      lowered: {
        ...lowered,
        basedOn: lowered.basedOn ?? defaultStyleOf({
          currentNative,
          elementType
        })
      }
    }),
    writes: lowered.writes
  };
}

// WinUI's message for a Style setter of a property the element's type lacks.
const MISSING_PROPERTY = /The property '(?<property>[\w.]+)' was not found in type/u;

// The setter WinUI refused for a property the element's type lacks: a class
// shared by elements of different types (`.quiet { color; text-wrap }` on a
// text block and a font icon) sets what only some of them have.
function refusedSetter({ error, setters }: {
  error: unknown;
  setters: LoweredStyle["setters"];
}) {
  const message = error instanceof Error ? error.message : String(error);
  const property = MISSING_PROPERTY.exec(message)?.groups?.["property"];
  return setters.find(setter => setter.property === property);
}

// WinUI's Style for a dictionary's XAML, or what it threw.
function loadStyle({ currentNative, xaml }: {
  currentNative: CssNative;
  xaml: string;
}) {
  try {
    return {
      style: currentNative.lookupStyle(currentNative.loadDictionary(xaml), STYLE_RESOURCE_KEY),
      error: undefined
    };
  } catch (error) {
    return {
      style: undefined,
      error
    };
  }
}

// The Style of lowered declarations. The same XAML is the same Style object,
// so a hot reload that left an element's declarations as they were does not
// set a new one on it. A property the element's type lacks is left out with a
// warning, as a browser ignores a property an element does not take; WinUI
// refuses any other Style with a message that names neither file nor rule.
function styleOfLowered({ currentNative, elementType, matched, lowered }: {
  currentNative: CssNative;
  elementType: string;
  matched: readonly RankedRule[];
  lowered: LoweredStyle;
}) {
  const xaml = styleDictionaryXaml({
    key: STYLE_RESOURCE_KEY,
    elementType,
    lowered
  });
  const known = stylesByXaml.get(xaml);
  const hasKnown = known !== undefined;
  if (hasKnown) {
    return known;
  }

  const { style, error } = loadStyle({
    currentNative,
    xaml
  });
  const isLoaded = style !== undefined;
  if (isLoaded) {
    const loaded = {
      style,
      setters: lowered.setters
    };
    stylesByXaml.set(xaml, loaded);
    return loaded;
  }

  const refused = refusedSetter({
    error,
    setters: lowered.setters
  });
  if (refused === undefined) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`<${elementType}> cannot take the style of ${describeRules(matched)}: ${reason} (a class used on elements of different types needs a rule per type)`, { cause: error });
  }

  warnOnce(`<${elementType}> has no ${refused.property}, so ${describeRules(matched)} leaves it out there`);
  const without: LoadedStyle = styleOfLowered({
    currentNative,
    elementType,
    matched,
    lowered: {
      ...lowered,
      setters: lowered.setters.filter(setter => setter !== refused)
    }
  });
  return without;
}

/** The built style of an element type and its rules. */
export function builtFor({ key, elementType, matched, inline }: {
  key: string;
  elementType: string;
  matched: RankedRule[];
  inline: Declaration[];
}) {
  const known = builtStyles.get(key);
  const hasKnown = known !== undefined;
  if (hasKnown) {
    return known;
  }

  const isCacheFull = builtStyles.size >= CACHE_LIMIT;
  if (isCacheFull) {
    builtStyles.clear();
    stylesByXaml.clear();
  }

  const built = buildStyle({
    elementType,
    matched,
    inline
  });
  builtStyles.set(key, built);
  return built;
}
