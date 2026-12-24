import { translate } from "#src/css/translate/translate/test-support/fixtures.js";
import type { MediaCondition } from "#src/css/parse/conditions/media.js";
import type { Rule } from "#src/css/translate/types.js";

function mediaText(media: MediaCondition | undefined) {
  if (media === undefined) {
    return "";
  }

  const { minWidth, query } = media;
  return ` @ ${query ?? `width > ${Math.trunc(minWidth ?? 0)}`}`;
}

function ruleText(rule: Rule) {
  const states = [rule.state, ...rule.moreStates ?? []].filter(state => state !== null).map(state => `:${state}`);
  const classes = [...rule.classes.map(name => `.${name}`), ...(rule.notClasses ?? []).map(name => `:not(.${name})`)];
  const declarations = rule.declarations.map(({ property, value }) => `${property}: ${value}`).join("; ");
  return `${rule.elementType ?? ""}${classes.join("")}${states.join("")}${mediaText(rule.media)} { ${declarations} }`;
}

/** The rules a stylesheet becomes, in the order they win, as text; an error of the translation is thrown. */
export function rulesOf(css: string) {
  const { sheet, diagnostics } = translate({ css });
  const [problem] = diagnostics.filter(({ severity }) => severity === "error");
  if (problem !== undefined) {
    throw new Error(problem.message);
  }

  return sheet.rules
    .filter(({ declarations }) => declarations.length > 0)
    .toSorted((first, second) => first.order - second.order)
    .map(ruleText);
}
