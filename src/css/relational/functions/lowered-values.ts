import { parseColor } from "#src/css/parse/color/colors.js";
import { replaceEnvironmentVariables } from "#src/css/parse/conditions/environment-variables.js";
import { foldMath } from "#src/css/parse/math/expression/fold.js";
import type { Block } from "#src/css/parse/syntax/parser.js";
import { referencesOf, replaceReferences } from "#src/css/translate/functions/variables/references.js";
import { flatRulesIn, styleRulesIn } from "./style-rules.ts";

// The values that lower a container's rules from the markup, worked out before
// they are read there: `gap: calc(2px * 2)` is `4px`, `flex: unset` is what a
// flex item starts from, and `align-items: var(--place)` the one value `:root`
// gives it. The stylesheet itself keeps what was written.

const CUSTOM_PROPERTY = "--";
const WORD = /^[a-z][a-z\s-]*$/iu;
const ROOT = /^(?::global\(\s*)?:root\)?$/iu;
const BACK_TO_INITIAL: ReadonlySet<string> = new Set(["initial", "unset", "revert"]);

// What each property of a container and of its children is where nothing sets it.
const INITIAL_VALUES: ReadonlyMap<string, string> = new Map([
  ["align-items", "normal"],
  ["justify-items", "normal"],
  ["place-items", "normal"],
  ["align-content", "normal"],
  ["justify-content", "normal"],
  ["place-content", "normal"],
  ["align-self", "auto"],
  ["justify-self", "auto"],
  ["place-self", "auto"],
  ["flex", "0 1 auto"],
  ["flex-grow", "0"],
  ["flex-shrink", "1"],
  ["flex-basis", "auto"],
  ["flex-direction", "row"],
  ["flex-wrap", "nowrap"],
  ["order", "0"]
]);

// The custom properties with one value in the whole stylesheet, which `:root` gives.
function rootValues(blocks: readonly Block[]) {
  const declared = flatRulesIn(blocks).flatMap(({ selector, wrappers, declarations }) => declarations
    .filter(({ property }) => property.startsWith(CUSTOM_PROPERTY))
    .map(({ property, value }) => ({
      property,
      value,
      isRoot: ROOT.test(selector.trim()) && wrappers.length === 0
    })));
  const byName = Map.groupBy(declared, ({ property }) => property);
  return new Map([...byName].flatMap(([name, all]) => {
    const [only] = all;
    const isPlain = only?.isRoot === true && all.length === 1;
    return isPlain ? [[name, only.value] as const] : [];
  }));
}

function workOut({ blocks, root }: {
  blocks: readonly Block[];
  root: ReadonlyMap<string, string>;
}) {
  for (const rule of styleRulesIn(blocks)) {
    for (const declaration of rule.declarations) {
      const initial = INITIAL_VALUES.get(declaration.property);
      const isLowered = initial !== undefined;
      const value = isLowered ? replaceReferences({
        value: declaration.value,
        valueOf: name => root.get(name) ?? null,
        isKept: name => !root.has(name)
      }) : declaration.value;
      const isBack = isLowered && BACK_TO_INITIAL.has(value.trim().toLowerCase());
      declaration.value = isBack ? initial : foldMath(replaceEnvironmentVariables(value));
    }

    workOut({
      blocks: [...rule.nested, ...rule.nestedAtRules],
      root
    });
  }
}

// The words (`center`) `:root` gives a property that only the lowered values read: they are no resource, so nothing is left to read them.
function spentWords(blocks: readonly Block[]) {
  const declarations = flatRulesIn(blocks).flatMap(rule => rule.declarations);
  const groups = Object.groupBy(declarations, ({ property }) => (INITIAL_VALUES.has(property) ? "lowered" : "kept"));
  const lowered = new Set((groups.lowered ?? []).flatMap(({ value }) => [...referencesOf(value)]));
  const kept = new Set((groups.kept ?? []).flatMap(({ value }) => [...referencesOf(value)]));
  return declarations.filter(({ property, value }) => lowered.has(property) && !kept.has(property) && WORD.test(value.trim()) && parseColor(value) === null);
}

/**
 * Works out the values of a stylesheet's blocks, in place, for what lowers its
 * containers.
 *
 * @returns The declarations nothing else reads, which the stylesheet is to lose.
 */
export function workOutValues(blocks: readonly Block[]) {
  const spent = spentWords(blocks);
  workOut({
    blocks,
    root: rootValues(blocks)
  });
  return spent;
}
