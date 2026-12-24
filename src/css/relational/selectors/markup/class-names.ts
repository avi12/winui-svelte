import type { AST } from "svelte/compiler";

type Expression = AST.ExpressionTag["expression"];
type ObjectExpression = Extract<Expression, { type: "ObjectExpression" }>;

/** The classes something always gives, those it gives sometimes, and whether it may give others. */
interface ClassNames {
  readonly always: readonly string[];
  readonly sometimes: readonly string[];
  readonly hasOthers: boolean;
}

/** What one expression of a class gives: names of its own, and other expressions, each always or sometimes. */
interface Reading {
  readonly names?: readonly string[];
  readonly parts?: readonly Expression[];
  /** Whether what it gives depends on a condition. */
  readonly isConditional?: boolean;
}

/** What gives no class. */
export const NO_NAMES: ClassNames = {
  always: [],
  sometimes: [],
  hasOthers: false
};

/** The names in a class text. */
export function namesIn(text: string) {
  return text.split(/\s+/u).filter(name => name !== "");
}

// One expression, or null for a value only the running app knows.
function reading(expression: Expression) {
  switch (expression.type) {
    case "Literal":
      return { names: typeof expression.value === "string" ? namesIn(expression.value) : [] } satisfies Reading;
    case "TemplateLiteral": {
      const isWhole = expression.expressions.length === 0;
      return isWhole ? { names: namesIn(expression.quasis[0]?.value.cooked ?? "") } satisfies Reading : null;
    }
    case "ArrayExpression": {
      const parts = expression.elements.flatMap(element => (element === null || element.type === "SpreadElement" ? [] : [element]));
      const hasSpread = expression.elements.some(element => element?.type === "SpreadElement");
      return hasSpread ? null : { parts } satisfies Reading;
    }
    case "LogicalExpression":
      return {
        parts: expression.operator === "&&" ? [expression.right] : [expression.left, expression.right],
        isConditional: true
      } satisfies Reading;
    case "ConditionalExpression":
      return {
        parts: [expression.consequent, expression.alternate],
        isConditional: true
      } satisfies Reading;
    default:
      return null;
  }
}

// `{ card: true, open: isOpen }`: the keys are names, written out unless they are computed.
function keysOf({ properties }: ObjectExpression) {
  const always: string[] = [];
  const sometimes: string[] = [];
  for (const property of properties) {
    const isWritten = property.type === "Property" && !property.computed;
    if (!isWritten) {
      return null;
    }

    const { key, value } = property;
    const text = key.type === "Literal" ? String(key.value) : "";
    const isAlways = value.type === "Literal" && value.value === true;
    (isAlways ? always : sometimes).push(...namesIn(key.type === "Identifier" ? key.name : text));
  }

  return {
    always,
    sometimes
  };
}

/**
 * The classes a `class={...}` always gives, those it gives sometimes, and
 * whether it may give others, reading it as clsx does: texts, arrays, objects
 * of conditions, and a text behind `&&` or a `? :`. A value only the running
 * app knows may give any class.
 */
export function classNamesOf(expression: Expression) {
  const always: string[] = [];
  const sometimes: string[] = [];
  let hasOthers = false;
  const pending = [{
    node: expression,
    isSometimes: false
  }];
  for (let next = pending.shift(); next !== undefined; next = pending.shift()) {
    const { node, isSometimes } = next;
    const isObject = node.type === "ObjectExpression";
    const keys = isObject ? keysOf(node) : null;
    const read = isObject ? {
      names: keys?.always ?? []
    } satisfies Reading : reading(node);
    hasOthers ||= read === null || (isObject && keys === null);
    sometimes.push(...keys?.sometimes ?? []);
    (isSometimes ? sometimes : always).push(...read?.names ?? []);
    const isConditional = isSometimes || read?.isConditional === true;
    pending.push(
      ...(read?.parts ?? []).map(part => ({
      node: part,
      isSometimes: isConditional
    }))
    );
  }

  return {
    always,
    sometimes,
    hasOthers
  };
}
