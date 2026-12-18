import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";
import { isSyntaxNode } from "#src/vite/hot-swap/syntax.js";

const LINE_COMMENT = "//";
const BLOCK_COMMENT = "/*";
const BLOCK_COMMENT_END = "*/";

/** The property `key` of a node, whatever it holds. */
export function fieldOf({ node, key }: {
  node: SyntaxNode;
  key: string;
}) {
  const value: unknown = Object.entries(node).find(([name]) => name === key)?.[1];
  return value;
}

/** The node under `key` of a node, if it holds one. */
export function childOf({ node, key }: {
  node: SyntaxNode;
  key: string;
}) {
  const value = fieldOf({
    node,
    key
  });
  return isSyntaxNode(value) ? value : undefined;
}

/** The nodes of the list under `key` of a node (a hole is dropped). */
export function listOf({ node, key }: {
  node: SyntaxNode;
  key: string;
}) {
  const value = fieldOf({
    node,
    key
  });
  return Array.isArray(value) ? value.filter(isSyntaxNode) : [];
}

/** Whether the boolean property `key` of a node is true. */
export function isFlagged({ node, key }: {
  node: SyntaxNode;
  key: string;
}) {
  return fieldOf({
    node,
    key
  }) === true;
}

/** The string property `key` of a node, if it holds one. */
export function stringOf({ node, key }: {
  node: SyntaxNode;
  key: string;
}) {
  const value = fieldOf({
    node,
    key
  });
  return typeof value === "string" ? value : undefined;
}

/** The name of an identifier node. */
export function identifierName(node: SyntaxNode | undefined) {
  const isIdentifier = node?.type === "Identifier" && typeof node.name === "string";
  return isIdentifier && typeof node.name === "string" ? node.name : undefined;
}

/** Whether a node is a function, an arrow or a method's function. */
export function isFunctionNode(node: SyntaxNode) {
  return node.type === "FunctionDeclaration" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression";
}

/** Whether a node is a class declaration or expression. */
export function isClassNode(node: SyntaxNode) {
  return node.type === "ClassDeclaration" || node.type === "ClassExpression";
}

// The parts of a binding pattern that bind names or hold more patterns.
function partsOf(pattern: SyntaxNode) {
  switch (pattern.type) {
    case "ObjectPattern":
      return listOf({
        node: pattern,
        key: "properties"
      }).flatMap(property => {
        const value = property.type === "Property" ? childOf({
          node: property,
          key: "value"
        }) : property;
        return value === undefined ? [] : [value];
      });
    case "ArrayPattern":
      return listOf({
        node: pattern,
        key: "elements"
      });
    case "AssignmentPattern":
    case "RestElement": {
      const target = childOf({
        node: pattern,
        key: pattern.type === "RestElement" ? "argument" : "left"
      });
      return target === undefined ? [] : [target];
    }

    default:
      return [];
  }
}

/** The identifiers a binding pattern declares. */
export function declaredIdentifiers(pattern: SyntaxNode) {
  const found: SyntaxNode[] = [];
  const pending = [pattern];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    if (node.type === "Identifier") {
      found.push(node);
    }

    pending.push(...partsOf(node));
  }

  return found.sort((first, second) => first.start - second.start);
}

/**
 * The position of the first `character` at or after `from` that is not inside
 * a comment, or -1.
 */
export function findToken({ code, from, token }: {
  code: string;
  from: number;
  token: string;
}) {
  let i = from;
  while (i < code.length) {
    if (code.startsWith(LINE_COMMENT, i)) {
      const lineEnd = code.indexOf("\n", i);
      i = lineEnd < 0 ? code.length : lineEnd + 1;
    } else if (code.startsWith(BLOCK_COMMENT, i)) {
      const commentEnd = code.indexOf(BLOCK_COMMENT_END, i + BLOCK_COMMENT.length);
      i = commentEnd < 0 ? code.length : commentEnd + BLOCK_COMMENT_END.length;
    } else if (code.startsWith(token, i)) {
      return i;
    } else {
      i += 1;
    }
  }

  return -1;
}
