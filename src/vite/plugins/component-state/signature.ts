import { fingerprint, identifierNames, isFunctionLike, isSyntaxNode, nodesOf } from "#src/vite/hot-swap/syntax.js";
import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";
import type { ESTree } from "vite";
import { componentFunction, isFunction } from "./scopes.ts";

/** What a component's module declares, by name: the text a kept value's code may depend on. */
export type Declarations = ReadonlyMap<string, SyntaxNode>;

// The names Svelte gives the parts of a destructured `$state`.
const DESTRUCTURED = /^(?:tmp|\$\$array)(?:_\d+)?$/u;

function declaredPartsOf(statement: SyntaxNode) {
  const declaration: unknown = "declaration" in statement ? statement.declaration : statement;
  const declared = isSyntaxNode(declaration) ? declaration : statement;
  const list: unknown = "declarations" in declared ? declared.declarations : undefined;
  return Array.isArray(list) ? list.filter(isSyntaxNode) : [declared];
}

function namesOfPart(part: SyntaxNode) {
  const id: unknown = "id" in part ? part.id : undefined;
  return isSyntaxNode(id) ? identifierNames(id) : [];
}

function declarationsIn(statements: readonly SyntaxNode[]) {
  const found: [string, SyntaxNode][] = [];
  for (const statement of statements) {
    for (const part of declaredPartsOf(statement)) {
      for (const name of namesOfPart(part)) {
        found.push([name, part]);
      }
    }
  }

  return found;
}

/**
 * The functions, classes and variables of a component's module and script.
 *
 * @param program - The compiled component.
 */
export function moduleDeclarations(program: ESTree.Program) {
  const component = program.body.map(statement => componentFunction({
    node: statement,
    ancestors: []
  })).find(found => found !== undefined);
  const declarations: Declarations = new Map([
    ...declarationsIn(program.body.filter(statement => statement !== component)),
    ...declarationsIn(component?.body?.body ?? [])
  ]);
  return declarations;
}

function isCode(node: SyntaxNode) {
  return isFunction(node) || node.type === "ClassDeclaration" || isFunctionLike(node);
}

function isCodeDeclaration(node: SyntaxNode) {
  const init: unknown = "init" in node ? node.init : undefined;
  return isCode(node) || isSyntaxNode(init) && isCode(init);
}

/**
 * A fingerprint of a `$state`'s initialiser. Besides its text it covers the
 * code the value may hold on to: the component's own functions and classes it
 * names, and whatever a function in it reaches, since a kept value goes on
 * running the code it was made with.
 *
 * @param options - The compiled component, the initialiser and the module's declarations.
 */
export function initialiserSignature({ code, initialiser, declarations }: {
  readonly code: string;
  readonly initialiser: SyntaxNode;
  readonly declarations: Declarations;
}) {
  const inFunctions = new Set(nodesOf(initialiser).filter(isCode).flatMap(node => [...identifierNames(node)]));
  const pending = [...identifierNames(initialiser)].map(name => ({
    name,
    isInCode: inFunctions.has(name)
  }));
  const reached = new Set<SyntaxNode>();
  for (const { name, isInCode } of pending) {
    const declaration = declarations.get(name);
    const isIncluded = declaration !== undefined && !reached.has(declaration) && (isInCode || isCodeDeclaration(declaration) || DESTRUCTURED.test(name));
    if (!isIncluded) {
      continue;
    }

    reached.add(declaration);
    const isHeld = isInCode || isCodeDeclaration(declaration);
    pending.push(
      ...[...identifierNames(declaration)].map(inner => ({
      name: inner,
      isInCode: isHeld
    }))
    );
  }

  return fingerprint([initialiser, ...reached].map(({ start, end }) => code.slice(start, end)).join("\n"));
}
