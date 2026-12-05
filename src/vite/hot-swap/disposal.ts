import { identifierNames, isFunctionLike, nodesOf } from "./syntax.ts";
import type { SyntaxNode } from "./syntax.ts";
import type { ESTree } from "vite";

const DISPOSING_CALL = /^import\.meta\.hot\??\.(?:dispose|prune)$/u;

function isCall(node: SyntaxNode): node is SyntaxNode & ESTree.CallExpression {
  return node.type === "CallExpression";
}

// The module's functions, by name: a dispose callback may only name one.
function topLevelFunctions(program: ESTree.Program) {
  const functions = new Map<string, SyntaxNode>();
  for (const statement of program.body) {
    const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
    if (declaration?.type === "FunctionDeclaration" && declaration.id !== null) {
      functions.set(declaration.id.name, declaration);
    }

    if (declaration?.type !== "VariableDeclaration") {
      continue;
    }

    for (const { id, init } of declaration.declarations) {
      if (id.type === "Identifier" && init !== null && isFunctionLike(init)) {
        functions.set(id.name, init);
      }
    }
  }

  return functions;
}

/**
 * The names a module's `import.meta.hot.dispose` (or `prune`) callbacks reach,
 * through its own functions too. A value the module disposes must be made
 * again: keeping a cleared timer or a closed connection would hand the next
 * evaluation a dead one.
 * @param options The module's code and its parsed program.
 */
export function disposedNames({ code, program }: {
  code: string;
  program: ESTree.Program;
}) {
  const pending: string[] = [];
  for (const node of nodesOf(program)) {
    if (!isCall(node)) {
      continue;
    }

    const { callee, arguments: parameters } = node;
    const isDisposing = DISPOSING_CALL.test(code.slice(callee.start, callee.end));
    if (isDisposing) {
      pending.push(...parameters.flatMap(parameter => [...identifierNames(parameter)]));
    }
  }

  const functions = topLevelFunctions(program);
  const names = new Set<string>();
  for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
    if (names.has(name)) {
      continue;
    }

    names.add(name);
    const body = functions.get(name);
    if (body !== undefined) {
      pending.push(...identifierNames(body));
    }
  }

  return names;
}
