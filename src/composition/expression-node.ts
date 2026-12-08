import type { Vector3Value } from "#src/components/values/values.js";
import type { CompositionObject } from "#winui/microsoft/ui/composition/CompositionObject";

// Composition expressions built from typed parts, apart from WinUI so the text
// they make is tested under `node --test`: a reference's members, number and
// vector literals, arithmetic and the expression language's functions each
// know their kind (scalar, two or three components), so a member that does not
// exist or an operand of the wrong kind fails to compile, and the expression
// prints its own text with the fewest parentheses that keep its meaning.

/** The kinds of value an expression has, as the Composition expression language types them. */
export const ExpressionKind = {
  SCALAR: "scalar",
  VECTOR2: "vector2",
  VECTOR3: "vector3"
} as const;

/** One of the kinds in `ExpressionKind`. */
export type ExpressionKind = (typeof ExpressionKind)[keyof typeof ExpressionKind];

/** A two-component value: a size, an anchor point. */
export interface Vector2Value {
  readonly x: number;
  readonly y: number;
}

/** The plain value of each kind. */
export interface ValueOfKind {
  readonly scalar: number;
  readonly vector2: Vector2Value;
  readonly vector3: Vector3Value;
}

// How tightly a part binds, low to high: a part is put in parentheses where it
// sits in a part that binds tighter.
export const Precedence = {
  ADDITIVE: 1,
  MULTIPLICATIVE: 2,
  UNARY: 3,
  ATOM: 4
} as const;

/** How tightly an operator binds. */
export type Precedence = (typeof Precedence)[keyof typeof Precedence];

export const Operator = {
  PLUS: "+",
  MINUS: "-",
  TIMES: "*",
  DIVIDED_BY: "/"
} as const;

/** The binary operators of a composition expression. */
export type Operator = (typeof Operator)[keyof typeof Operator];

const OPERATOR_PRECEDENCE = new Map<Operator, Precedence>([
  [Operator.PLUS, Precedence.ADDITIVE],
  [Operator.MINUS, Precedence.ADDITIVE],
  [Operator.TIMES, Precedence.MULTIPLICATIVE],
  [Operator.DIVIDED_BY, Precedence.MULTIPLICATIVE]
]);

// The operators whose right operand of the same precedence changes the meaning without parentheses.
const NON_ASSOCIATIVE = new Set<Operator>([Operator.MINUS, Operator.DIVIDED_BY]);

const FRACTION_DIGITS = 6;

/** The objects an expression names, by the parameter name it gives each. */
export type ExpressionReferences = ReadonlyMap<string, CompositionObject>;

/** A piece of expression text with its precedence and references. */
export interface ExpressionNode {
  readonly text: string;
  readonly precedence: Precedence;
  readonly references: ExpressionReferences;
}

/**
 * A number as an expression spells it: six fraction digits at most, no
 * trailing zeros.
 */
export function numberText(value: number) {
  return String(Number(value.toFixed(FRACTION_DIGITS)));
}

function mergeReferences(nodes: readonly ExpressionNode[]) {
  const merged = new Map<string, CompositionObject>();
  for (const node of nodes) {
    for (const [name, source] of node.references) {
      const bound = merged.get(name);
      const isClash = bound !== undefined && bound !== source;
      if (isClash) {
        throw new Error(`two objects are named ${name} in one expression`);
      }

      merged.set(name, source);
    }
  }

  return merged;
}

function wrapped({ node, isWrapped }: {
  node: ExpressionNode;
  isWrapped: boolean;
}) {
  return isWrapped ? `(${node.text})` : node.text;
}

/** Two nodes joined by an operator. */
export function binaryNode({ left, operator, right }: {
  left: ExpressionNode;
  operator: Operator;
  right: ExpressionNode;
}) {
  const precedence = OPERATOR_PRECEDENCE.get(operator) ?? Precedence.ADDITIVE;
  const isRightLoose = right.precedence < precedence || right.precedence === Precedence.UNARY;
  const isRightRegrouped = right.precedence === precedence && NON_ASSOCIATIVE.has(operator);
  const leftText = wrapped({
    node: left,
    isWrapped: left.precedence < precedence
  });
  const rightText = wrapped({
    node: right,
    isWrapped: isRightLoose || isRightRegrouped
  });
  return {
    text: `${leftText} ${operator} ${rightText}`,
    precedence,
    references: mergeReferences([left, right])
  };
}

/** A call of a composition function. */
export function callNode({ name, nodes }: {
  name: string;
  nodes: readonly ExpressionNode[];
}) {
  return {
    text: `${name}(${nodes.map(node => node.text).join(", ")})`,
    precedence: Precedence.ATOM,
    references: mergeReferences(nodes)
  };
}

/** A node with its sign flipped. */
export function negatedNode(node: ExpressionNode) {
  return {
    text: `-${wrapped({
      node,
      isWrapped: node.precedence <= Precedence.UNARY
    })}`,
    precedence: Precedence.UNARY,
    references: node.references
  };
}

/** A number written as it is. */
export function literalNode(value: number) {
  return {
    text: numberText(value),
    precedence: value < 0 ? Precedence.UNARY : Precedence.ATOM,
    references: new Map()
  };
}

/** A member read from a node. */
export function memberNode({ node, member }: {
  node: ExpressionNode;
  member: string;
}) {
  return {
    text: `${node.text}.${member}`,
    precedence: Precedence.ATOM,
    references: node.references
  };
}
