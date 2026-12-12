import { expressionNodes } from "winui-svelte-ide/previews/expressions/expression-ast.ts";

/** The text inside a string or in a static part of a template, where it is in the expression. */
export interface Literal {
  /** The offset of its first character, after the quote, the backtick, `}` or `${`'s end. */
  start: number;
  /** The text as written. */
  text: string;
}

/**
 * Each string of an expression, and each static part of a template (the text around its `${...}`), whose
 * substitutions are searched for strings of their own. A string is one literal, so `"a"` and `` `a` `` are alike.
 *
 * @example
 * literalsOf({ expression: "on ? `a${b}c` : 'd'", base: 0 }).map(literal => literal.text); // ["a", "c", "d"]
 * literalsOf({ expression: "``" }).length; // 1
 * literalsOf({ expression: "a + b" }); // []
 */
export function literalsOf({ expression, base = 0 }: { expression: string; base?: number }) {
  const literals: Literal[] = [];
  for (const node of expressionNodes(expression)) {
    const { fields } = node;
    const isString = node.type === "Literal" && typeof fields.get("value") === "string";
    // A template without a substitution is a string, empty or not; around one, an empty part is nothing
    const isPart = node.type === "TemplateElement";
    const isEmptyPart = isPart && node.start === node.end;
    const isPlainPart = isPart && expression.charAt(node.start - 1) === "`" && expression.charAt(node.end) === "`";
    if (isString || (isPart && (!isEmptyPart || isPlainPart))) {
      const quote = isString ? 1 : 0;
      literals.push({
        start: base + node.start + quote,
        text: expression.slice(node.start + quote, node.end - quote)
      });
    }
  }

  return literals.toSorted((first, second) => first.start - second.start);
}
