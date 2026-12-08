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

/** A WinUI style and the writes that go with it. */
export interface BuiltStyle {
  style: object | null;
  writes: LoweredStyle["writes"];
}

const CACHE_LIMIT = 2000;

// Each Style is loaded in a dictionary of its own, so one key does for all.
const STYLE_RESOURCE_KEY = "css-style";

export const classSeparator = /\s+/u;

// Each element type's Default<Type>Style, or null where WinUI has none.
const defaultStyles = new Map<string, string | null>();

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
      writes: lowered.writes
    };
  }

  // The same XAML is the same Style object, so a hot reload that left an
  // element's declarations as they were does not set a new one on it.
  const based = {
    ...lowered,
    basedOn: lowered.basedOn ?? defaultStyleOf({
      currentNative,
      elementType
    })
  };
  const xaml = styleDictionaryXaml({
    key: STYLE_RESOURCE_KEY,
    elementType,
    lowered: based
  });
  const known = stylesByXaml.get(xaml);
  const hasKnown = known !== undefined;
  if (hasKnown) {
    return {
      style: known,
      writes: lowered.writes
    };
  }

  const style = styleOfXaml({
    currentNative,
    xaml,
    elementType,
    matched
  });
  stylesByXaml.set(xaml, style);
  return {
    style,
    writes: lowered.writes
  };
}

// WinUI refuses a Style whose property the element's type lacks (a font-size
// on a path-icon) with a message that names neither file nor rule.
function styleOfXaml({ currentNative, xaml, elementType, matched }: {
  currentNative: CssNative;
  xaml: string;
  elementType: string;
  matched: readonly RankedRule[];
}) {
  try {
    return currentNative.lookupStyle(currentNative.loadDictionary(xaml), STYLE_RESOURCE_KEY);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`<${elementType}> cannot take the style of ${describeRules(matched)}: ${reason} (a class used on elements of different types needs a rule per type)`, { cause: error });
  }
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
