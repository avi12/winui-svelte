import { parse } from "svelte/compiler";

/** A node of a JavaScript expression, as the Svelte compiler parses it: its kind and where it sits in the expression. */
export interface ExpressionNode {
  type: string;
  /** The offset of its first character in the expression. */
  start: number;
  /** The offset after its last character. */
  end: number;
  /** The node's fields. */
  fields: Map<string, unknown>;
  /** How far the expression sits from the start of the text the compiler parsed. */
  shift: number;
}

const WRAPPER_HEAD = "<i a={";
const WRAPPER_TAIL = "} />";

let lastExpression: string | undefined;
let lastNodes: ExpressionNode[] = [];

// The compiler's node as one of ours, moved to where it sits in the expression
function nodeOf({ value, shift }: { value: unknown; shift: number }) {
  const isObject = typeof value === "object" && value !== null;
  const hasPlace = isObject && "type" in value && "start" in value && "end" in value;
  if (!hasPlace) {
    return undefined;
  }

  const { type, start, end } = value;
  const isLocated = typeof type === "string" && typeof start === "number" && typeof end === "number";
  return isLocated
    ? ({
        type,
        start: start - shift,
        end: end - shift,
        shift,
        fields: new Map(Object.entries(value))
      } satisfies ExpressionNode)
    : undefined;
}

/**
 * The node a field of a node holds, if it holds one.
 * @example
 * fieldNode(expressionNodes("a.b")[0], "object")?.type; // "Identifier"
 * fieldNode(expressionNodes("a.b")[0], "computed"); // undefined
 * fieldNode(expressionNodes("a.b")[0], "nothing"); // undefined
 */
export function fieldNode({ node, key }: { node: ExpressionNode | undefined; key: string }) {
  return nodeOf({
    value: node?.fields.get(key),
    shift: node?.shift ?? 0
  });
}

// A name after a dot (`a.icon`) and an object key (`{ icon: 1 }`) is not a reference to a variable
function skippedKey(node: ExpressionNode) {
  const isName = node.fields.get("computed") !== true;
  if (node.type === "MemberExpression" && isName) {
    return "property";
  }

  return node.type === "Property" && isName ? "key" : undefined;
}

function flatten({ node, found }: { node: ExpressionNode; found: ExpressionNode[] }) {
  found.push(node);
  const skipped = skippedKey(node);
  for (const [key, field] of node.fields) {
    for (const item of key === skipped ? [] : [field].flat()) {
      const child = nodeOf({
        value: item,
        shift: node.shift
      });
      if (child !== undefined) {
        flatten({
          node: child,
          found
        });
      }
    }
  }
}

/**
 * Every node of a JavaScript expression in the order it is written, as the Svelte compiler parses it (the name after a
 * dot and an object key are not visited). Nothing for an expression that does not parse, as one still being typed.
 * @example
 * expressionNodes("a ? 'b' : c.d").filter(node => node.type === "Literal").length; // 1
 * expressionNodes("a(").length; // 0
 * expressionNodes("").length; // 0
 */
export function expressionNodes(expression: string) {
  if (expression === lastExpression) {
    return lastNodes;
  }

  const found: ExpressionNode[] = [];
  try {
    const root = parse(`${WRAPPER_HEAD}${expression}${WRAPPER_TAIL}`, {
      modern: true
    });
    const [element] = root.fragment.nodes;
    const attribute = element?.type === "RegularElement" ? element.attributes[0] : undefined;
    const value = attribute?.type === "Attribute" ? attribute.value : undefined;
    const tag = Array.isArray(value) || value === true ? undefined : value;
    const node = nodeOf({
      value: tag?.expression,
      shift: WRAPPER_HEAD.length
    });
    if (node !== undefined) {
      flatten({
        node,
        found
      });
    }
  } catch {
    found.length = 0;
  }

  lastExpression = expression;
  lastNodes = found;
  return found;
}
