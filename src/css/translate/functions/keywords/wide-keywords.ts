import type { LowerOptions } from "#src/css/parse/syntax/reader.js";
import { ALL_PROPERTIES, Rollback } from "#src/css/translate/engine/cascade.js";
import type { Expansion, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { propertyGroups } from "#src/css/translate/properties.js";
import { expandDeclaration } from "#src/css/translate/shorthand/shorthands.js";
import { inheritProblem } from "./inheriting-elements.ts";
import { INHERIT_REASON } from "#src/css/translate/unsupported/function-reasons.js";
import { type Declaration, type Rule, SEVERITY_ERROR } from "#src/css/translate/types.js";

// The keywords every property takes. A Style that sets nothing leaves a
// property to WinUI, which is what `unset`, `initial` and `revert` ask for: the
// cascade drops them (`computeDeclarations`). `revert-rule` is resolved here,
// since a rule is written out in full, and `inherit` is `unset` for what WinUI
// itself inherits.

const REVERT_RULE = "revert-rule";
const INHERIT = "inherit";
const ROLLBACKS: ReadonlySet<string> = new Set(Object.values(Rollback));

// What a text element takes from the control around it when nothing sets it, as CSS inherits it.
const INHERITED_PROPERTIES: ReadonlySet<string> = new Set([
  "color",
  "font",
  "font-family",
  "font-size",
  "font-stretch",
  "font-style",
  "font-weight",
  "letter-spacing",
  "direction"
]);

// Values that between them make a shorthand give every longhand it has.
const PROBES = [
  "0",
  "1px",
  "none",
  "red",
  "center",
  "row wrap",
  "visible hidden",
  "small-caps",
  "1px solid red",
  "1 / 2 / 3 / 4",
  "linear-gradient(red, blue)",
  "italic 700 14px/20px Arial",
  "a 1s ease 1s 2 reverse both paused",
  "a / size",
  "0% 100%"
];

interface Tables {
  options: LowerOptions;
  /** The shorthands of the opt-in groups and the build's own. */
  shorthands: ReadonlyMap<string, Expansion>;
  /** Those groups. */
  groups: readonly PropertyGroup[];
}

// The property, or for a shorthand the longhands it can set: the ones a group lowers.
function propertiesOf({ declaration, tables }: {
  declaration: Declaration;
  tables: Tables;
}) {
  const names = new Set([declaration.property]);
  for (const value of PROBES) {
    const expanded = expandDeclaration({
      declaration: {
        ...declaration,
        value
      },
      options: {
        ...tables.options,
        report() {}
      },
      extra: tables.shorthands
    });
    for (const { property } of expanded) {
      names.add(property);
    }
  }

  const members = new Set([...propertyGroups, ...tables.groups].flatMap(group => group.members));
  return names.intersection(members);
}

function keywordOf(declaration: Declaration) {
  const word = declaration.value.trim().toLowerCase();
  const isKeyword = ROLLBACKS.has(word) || word === REVERT_RULE || word === INHERIT;
  const isCustomProperty = declaration.property.startsWith("--");
  return isKeyword && !isCustomProperty ? word : null;
}

/** Whether the value of a declaration is a keyword every property takes. */
export function isWideKeyword(declaration: Declaration) {
  return keywordOf(declaration) !== null;
}

function reportUnknown({ declaration, options }: {
  declaration: Declaration;
  options: LowerOptions;
}) {
  options.report({
    severity: SEVERITY_ERROR,
    message: `${declaration.property} has no WinUI meaning (${options.explainUnsupported?.(declaration.property) ?? ""})`,
    position: declaration.at
  });
}

/** Why a property cannot be `inherit`ed by an element (null for any), or null where it can. */
export function problemOfInherit({ property, elementType }: {
  property: string;
  elementType: string | null;
}) {
  const isInheritable = INHERITED_PROPERTIES.has(property);
  if (!isInheritable) {
    return INHERIT_REASON;
  }

  return elementType === null ? null : inheritProblem(elementType);
}

// The declarations a keyword leaves, given the ones before it in the rule.
function applied({ keyword, declaration, earlier, tables }: {
  keyword: string;
  declaration: Declaration;
  earlier: readonly Declaration[];
  tables: Tables;
}) {
  const isEverything = declaration.property === ALL_PROPERTIES;
  const properties = isEverything ? new Set([ALL_PROPERTIES]) : propertiesOf({
    declaration,
    tables
  });
  const isUnknown = properties.size === 0;
  if (isUnknown) {
    reportUnknown({
      declaration,
      options: tables.options
    });
    return [...earlier];
  }

  const isRuleReverted = keyword === REVERT_RULE;
  if (isRuleReverted) {
    return earlier.filter(({ property, isImportant }) => {
      const isGivenBack = isImportant === declaration.isImportant && (isEverything || properties.has(property));
      return !isGivenBack;
    });
  }

  const isInherit = keyword === INHERIT;
  const problem = isInherit ? problemOfInherit({
    property: declaration.property,
    elementType: tables.options.elementType
  }) : null;
  const isRefused = problem !== null;
  if (isRefused) {
    tables.options.report({
      severity: SEVERITY_ERROR,
      message: `${declaration.property}: ${INHERIT} has no WinUI meaning (${problem})`,
      position: declaration.at
    });
    return [...earlier];
  }

  return [...earlier, ...[...properties].map(property => ({
    ...declaration,
    property,
    value: isInherit ? Rollback.UNSET : keyword
  } satisfies Declaration))];
}

/** Whether a declaration only gives a property back, to WinUI or to the layers below: it needs no parser and sets nothing itself. */
export function isRollback(declaration: Declaration) {
  return ROLLBACKS.has(declaration.value);
}

/** The rules with only the declarations that set something. */
export function withoutRollbacks(rules: readonly Rule[]) {
  return rules.map(rule => ({
    ...rule,
    declarations: rule.declarations.filter(declaration => !isRollback(declaration))
  } satisfies Rule));
}

/**
 * The declarations of a rule with its shorthands written out as longhands, and
 * the keywords every property takes (`unset`, `revert-layer`, `inherit`...) as
 * the cascade reads them.
 */
export function expandRule({ declarations, ...tables }: Tables & {
  declarations: readonly Declaration[];
}) {
  let expanded: Declaration[] = [];
  for (const declaration of declarations) {
    const keyword = keywordOf(declaration);
    const isKeyword = keyword !== null;
    if (isKeyword) {
      expanded = applied({
        keyword,
        declaration,
        earlier: expanded,
        tables
      });
      continue;
    }

    expanded.push(
      ...expandDeclaration({
        declaration,
        options: tables.options,
        extra: tables.shorthands
      })
    );
  }

  return expanded;
}
