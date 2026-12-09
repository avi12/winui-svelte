import type { Declaration, ResourceEntry, Rule } from "#src/css/translate/types.js";
import type { ResourceCatalogue } from "#src/css/runtime/sheets/resources.js";
import { aliasEntries, resourceDictionaryXaml, variableEntries } from "#src/css/translate/engine/variables.js";
import type { Translator } from "./translator.ts";
import { ColorScheme } from "#src/css/translate/types.js";
import { originalDeclaration, reportDeclarationProblem, reportDeclarations } from "./translator.ts";
import type { VariableEntry } from "#src/css/translate/engine/variables.js";
import type { RuleBlock } from "#src/css/parse/syntax/parser.js";
import type { ParsedSelector } from "#src/css/parse/selectors/selectors.js";
import type { MediaCondition } from "#src/css/parse/conditions/media.js";
import { flattenNestedSelector } from "#src/css/parse/selectors/selectors.js";

/** A resource dictionary with the aliases of its variables. */
export function dictionaryWithAliases({ entries, catalogue }: {
  entries: ResourceEntry[];
  catalogue: ResourceCatalogue;
}) {
  return resourceDictionaryXaml([...entries, ...aliasEntries({
    entries,
    catalogue
  })]);
}

// Name to value of the custom properties declared so far, a later one winning:
// what `var(--name)` in another custom property stands for.
// The resources a rule's custom properties define on each element it matches.
function scopedResources({ translator, customProperties, scheme }: {
  translator: Translator;
  customProperties: Declaration[];
  scheme: ColorScheme;
}) {
  const declared = [
    ...translator.variables,
    ...customProperties.map(custom => ({
      name: custom.property,
      value: custom.value,
      scheme
    }))
  ];
  const entries = customProperties.flatMap(custom => variableEntries({
    variable: {
      name: custom.property,
      value: custom.value,
      scheme
    },
    catalogue: translator.input.resources,
    declared,
    reportProblem: message => reportDeclarationProblem({
      translator,
      at: custom.at,
      message
    })
  }));
  for (const entry of entries) {
    translator.kinds.set(entry.key, entry.kind);
  }

  return entries.length === 0 ? null : dictionaryWithAliases({
    entries: entries.map(entryOf),
    catalogue: translator.input.resources
  });
}

/** The resource entry of a variable. */
export function entryOf({ scheme, key, xaml }: VariableEntry) {
  return {
    scheme,
    key,
    xaml
  } satisfies ResourceEntry;
}

// One selector of a rule: `:root` custom properties become the app's
// resources, a rule's own become resources of the elements it matches, and its
// other declarations a rule, unless the selector or the @media cannot style.
/** Adds the rule of one selector. */
export function addSelectorRule({ translator, block, selector, scheme, media }: {
  translator: Translator;
  block: RuleBlock;
  selector: ParsedSelector;
  scheme: ColorScheme;
  media: MediaCondition | null;
}) {
  const declarations = block.declarations.map(declaration => originalDeclaration({
    translator,
    declaration
  }));
  const customProperties = declarations.filter(declaration => declaration.property.startsWith("--"));
  const properties = declarations.filter(declaration => !declaration.property.startsWith("--"));
  if (selector.isRoot) {
    const isSizeConditional = media !== null && scheme === ColorScheme.DEFAULT;
    if (isSizeConditional) {
      reportDeclarations({
        translator,
        declarations,
        message: "has no WinUI meaning here (a custom property of :root cannot depend on the window's size or the environment: put the query around a rule, or use (prefers-color-scheme), (forced-colors: active) or (prefers-contrast: more), which WinUI's theme dictionaries follow)"
      });
      return;
    }

    for (const custom of customProperties) {
      translator.variables.push({
        name: custom.property,
        value: custom.value,
        scheme,
        at: custom.at
      });
    }

    reportDeclarations({
      translator,
      declarations: properties,
      message: "has no WinUI meaning (:root styles no element; it can only declare custom properties)"
    });
    return;
  }

  const hasState = selector.state !== null;
  if (hasState) {
    reportDeclarations({
      translator,
      declarations: customProperties,
      message: `has no WinUI meaning in a :${selector.state} rule (the control's own template drives that state: override the resource it reads for it, such as --button-background-pointer-over)`
    });
  }

  const resourcesXaml = hasState ? null : scopedResources({
    translator,
    customProperties,
    scheme
  });
  const isSchemeConditional = scheme !== ColorScheme.DEFAULT;
  const hasSchemeProperties = isSchemeConditional && properties.length > 0 && media !== null;
  if (hasSchemeProperties) {
    pushRule({
      translator,
      rule: ruleOf({
        translator,
        selector,
        declarations: properties,
        media,
        resourcesXaml: null
      })
    });
  }

  const isUseless = isSchemeConditional && resourcesXaml === null;
  if (isUseless) {
    return;
  }

  const hasOwnMedia = media !== null && !isSchemeConditional;
  pushRule({
    translator,
    rule: ruleOf({
      translator,
      selector,
      declarations: isSchemeConditional ? [] : properties,
      media: hasOwnMedia ? media : null,
      resourcesXaml
    })
  });
}

function ruleOf({ translator, selector, declarations, media, resourcesXaml }: {
  translator: Translator;
  selector: ParsedSelector;
  declarations: Declaration[];
  media: MediaCondition | null;
  resourcesXaml: string | null;
}) {
  return {
    elementType: selector.elementType,
    classes: selector.classes,
    ...selector.notClasses.length === 0 ? {} : { notClasses: selector.notClasses },
    state: selector.state,
    specificity: selector.specificity,
    order: translator.nextOrder,
    declarations,
    ...media === null ? {} : { media },
    ...translator.isStartingStyle ? { startingStyle: true as const } : {},
    resourcesXaml
  } satisfies Rule;
}

function pushRule({ translator, rule }: {
  translator: Translator;
  rule: Rule;
}) {
  translator.rules.push(rule);
  const { current } = translator.layers;
  const isLayered = current !== null;
  if (isLayered) {
    translator.ruleLayers.set(rule, current);
  }

  translator.nextOrder++;
}

// A rule inside a nested at-rule, its `&` the selector of the rule around the at-rule.
/** Resolves a nested selector against its parent. */
export function withParent({ child, parent }: {
  child: RuleBlock;
  parent: string;
}) {
  return {
    ...child,
    selector: flattenNestedSelector({
      parent,
      child: child.selector
    })
  };
}
