import { identifierNames, isSyntaxNode, nodesOf } from "#src/vite/hot-swap/syntax.js";
import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";
import type { ESTree } from "vite";

/** The nodes around one, outermost first. */
export type Ancestors = readonly SyntaxNode[];

const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);
const CLASSES = new Set(["ClassDeclaration", "ClassExpression"]);
// What stands between a component's function and a state its script declares.
const DECLARING = new Set(["BlockStatement", "FunctionBody", "VariableDeclaration", "VariableDeclarator", "CallExpression"]);
const COMPONENT_ANCHOR = "$$anchor";
const OWN_REFERENCES = new Set(["ThisExpression", "Super"]);
const PARAMETER_LIST = "arguments";

/** Whether a node is a function of any kind. */
export function isFunction(node: SyntaxNode): node is SyntaxNode & ESTree.Function {
  return FUNCTIONS.has(node.type);
}

function isClass(node: SyntaxNode): node is SyntaxNode & ESTree.Class {
  return CLASSES.has(node.type);
}

/** The function Svelte compiled a component to, when the node is it. */
export function componentFunction({ node, ancestors }: {
  readonly node: SyntaxNode;
  readonly ancestors: Ancestors;
}) {
  const isTopLevel = ancestors.every(({ type }) => type === "Program" || type === "ExportDefaultDeclaration");
  const isCandidate = isTopLevel && node.type === "FunctionDeclaration" && isFunction(node);
  if (!isCandidate) {
    return undefined;
  }

  const [anchor] = node.params;
  const isComponent = anchor?.type === "Identifier" && anchor.name === COMPONENT_ANCHOR;
  return isComponent ? node : undefined;
}

// The ancestors inside the component's function, or all of them.
function innerAncestors(ancestors: Ancestors) {
  const iComponent = ancestors.findIndex((node, i) => componentFunction({
    node,
    ancestors: ancestors.slice(0, i)
  }) !== undefined);
  return ancestors.slice(iComponent + 1);
}

/** Whether a state is a variable of the component's own script, outside any block, function or class. */
export function isOwnStatement(ancestors: Ancestors) {
  const inner = innerAncestors(ancestors);
  const blocks = inner.filter(({ type }) => type === "BlockStatement" || type === "FunctionBody");
  const isInComponent = inner.length < ancestors.length;
  return isInComponent && blocks.length === 1 && inner.every(({ type }) => DECLARING.has(type));
}

function takesParameters(node: SyntaxNode) {
  if (isFunction(node)) {
    return node.params.length > 0;
  }

  if (!isClass(node)) {
    return false;
  }

  const maker = node.body.body.find(member => member.type === "MethodDefinition" && member.kind === "constructor");
  // A class without a constructor hands what it is given to the one it extends
  return maker?.type === "MethodDefinition" ? maker.value.params.length > 0 : node.superClass !== null;
}

/** Whether a function or class around a state is made with parameters, so two of its states may stand for different things. */
export function hasParameters(ancestors: Ancestors) {
  return innerAncestors(ancestors).some(takesParameters);
}

// The names the blocks, loops and functions around a state declare.
function localNames(ancestors: Ancestors) {
  const names = new Set<string>();
  // Outside a component, what is around the outermost function is the module's own
  const inner = innerAncestors(ancestors);
  const isInComponent = inner.length < ancestors.length;
  const iFirst = isInComponent ? 1 : inner.findIndex(isFunction);
  const outermost = iFirst === -1 ? undefined : inner[iFirst];
  for (const node of outermost === undefined ? [] : nodesOf(outermost)) {
    const declared: unknown[] = isFunction(node) ? [node.id, ...node.params] : [];
    if (node.type === "VariableDeclarator" && "id" in node) {
      declared.push(node.id);
    }

    for (const pattern of declared.filter(isSyntaxNode)) {
      for (const name of identifierNames(pattern)) {
        names.add(name);
      }
    }
  }

  return names;
}

/**
 * Whether an initialiser reads what only the function around it knows (a
 * parameter, a local, `this`), so its value may differ between two calls.
 *
 * @param options - The initialiser, and the nodes around it.
 */
export function readsLocal({ node, ancestors }: {
  readonly node: SyntaxNode;
  readonly ancestors: Ancestors;
}) {
  const locals = localNames(ancestors);
  const names = identifierNames(node);
  const isOwnReference = nodesOf(node).some(({ type }) => OWN_REFERENCES.has(type));
  return isOwnReference || names.has(PARAMETER_LIST) || [...names].some(name => locals.has(name));
}
