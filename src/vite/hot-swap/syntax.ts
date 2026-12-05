import type { ESTree } from "vite";

const FNV_OFFSET = 0x81_1c_9d_c5;
const FNV_PRIME = 0x01_00_01_93;
const HEXADECIMAL = 16;

/** Any node of the parsed program, with its source range. */
export interface SyntaxNode {
  readonly type: string;
  readonly start: number;
  readonly end: number;
  readonly name?: unknown;
}

/** One binding of a variable declaration. */
export type Declarator = ESTree.VariableDeclarator;

function isSyntaxNode(value: unknown): value is SyntaxNode {
  return typeof value === "object" && value !== null && "type" in value && typeof value.type === "string";
}

function childrenOf(node: SyntaxNode) {
  const children: SyntaxNode[] = [];
  for (const value of Object.values(node)) {
    const candidates: unknown[] = Array.isArray(value) ? value : [value];
    children.push(...candidates.filter(isSyntaxNode));
  }

  return children;
}

/**
 * A node and every node under it.
 * @param node The node to walk.
 */
export function nodesOf(node: SyntaxNode) {
  const found: SyntaxNode[] = [];
  const pending = [node];
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    found.push(current);
    pending.push(...childrenOf(current));
  }

  return found;
}

/**
 * Every identifier name a node contains.
 * @param node The node to search.
 */
export function identifierNames(node: SyntaxNode) {
  const names = new Set<string>();
  for (const { type, name } of nodesOf(node)) {
    const isIdentifier = type === "Identifier" && typeof name === "string";
    if (isIdentifier) {
      names.add(name);
    }
  }

  return names;
}

/**
 * FNV-1a: a short, stable fingerprint of an initialiser's source.
 * @param text The source to fingerprint.
 */
export function fingerprint(text: string) {
  let hash = FNV_OFFSET;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), FNV_PRIME) >>> 0;
  }

  return hash.toString(HEXADECIMAL);
}

/**
 * Whether a node is a function or class expression.
 * @param node The initialiser, if any.
 */
export function isFunctionLike(node: SyntaxNode | null) {
  const type = node?.type;
  return type === "ArrowFunctionExpression" || type === "FunctionExpression" || type === "ClassExpression";
}

/**
 * What makes a value worth keeping: an emitter, a store, a Map, a timer.
 * @param node The initialiser, if any.
 */
export function isMadeByCall(node: ESTree.Expression | null) {
  if (node === null) {
    return false;
  }

  const isCall = node.type === "CallExpression" || node.type === "NewExpression";
  const isOptionalCall = node.type === "ChainExpression" && node.expression.type === "CallExpression";
  return isCall || isOptionalCall;
}

/**
 * Whether a class uses `#private` members.
 * @param node The class.
 */
export function hasPrivateMembers(node: SyntaxNode) {
  return nodesOf(node).some(candidate => candidate.type === "PrivateIdentifier");
}
