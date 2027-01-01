import { fingerprint, identifierNames, isFunctionLike } from "./syntax.ts";
import type { SyntaxNode } from "./syntax.ts";
import type { ESTree } from "vite";

/**
 * What a kept value is signed with: its initialiser's source, and that of the
 * module's variables it reads (transitively), so editing a table a kept
 * `new Set(TABLE)` is made from makes it again.
 * @param options The module's code and its parsed program.
 */
export function createSigner({ code, program }: {
  code: string;
  program: ESTree.Program;
}) {
  function text(node: SyntaxNode) {
    return code.slice(node.start, node.end);
  }

  // The source of each top-level variable's initialiser.
  const variableSources = new Map<string, string>();
  for (const statement of program.body) {
    const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
    if (declaration?.type !== "VariableDeclaration") {
      continue;
    }

    for (const { id, init } of declaration.declarations) {
      if (init === null || isFunctionLike(init)) {
        continue;
      }

      for (const name of identifierNames(id)) {
        variableSources.set(name, text(init));
      }
    }
  }

  return function signatureOf(init: SyntaxNode | null) {
    if (init === null) {
      return fingerprint("");
    }

    const parts = [text(init)];
    const seen = new Set<string>();
    const pending = [...identifierNames(init)];
    for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
      const variableSource = variableSources.get(name);
      const isNewVariable = variableSource !== undefined && !seen.has(name);
      if (!isNewVariable) {
        continue;
      }

      seen.add(name);
      parts.push(variableSource);
    }

    return fingerprint(parts.join("\n"));
  };
}

const REWRITE_PREFIX = "__winui";

/**
 * The names a module imports, which an initialiser may read: what a kept value
 * made from an import must be made again for once that import was swapped.
 * @param program The module's parsed program.
 */
export function createImportReader(program: ESTree.Program) {
  const imported = new Set<string>();
  for (const statement of program.body) {
    if (statement.type !== "ImportDeclaration") {
      continue;
    }

    for (const { local } of statement.specifiers) {
      // What the rewrites import for themselves is made again by each evaluation
      if (!local.name.startsWith(REWRITE_PREFIX)) {
        imported.add(local.name);
      }
    }
  }

  const localFunctions = functionsByName(program);

  return function readsOf(init: SyntaxNode | null) {
    if (init === null) {
      return [];
    }

    const reads = new Set<string>();
    const visited = new Set<string>();
    const pending: SyntaxNode[] = [init];
    for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
      for (const name of identifierNames(node)) {
        if (imported.has(name)) {
          reads.add(name);
        }

        const body = localFunctions.get(name);
        const isUnvisitedFunction = body !== undefined && !visited.has(name);
        if (isUnvisitedFunction) {
          visited.add(name);
          pending.push(body);
        }
      }
    }

    return [...reads];
  };
}

// Top-level functions by name: an initialiser that calls one reads what it reads
function functionsByName(program: ESTree.Program) {
  const functions = new Map<string, SyntaxNode>();
  for (const statement of program.body) {
    const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
    if (declaration?.type === "FunctionDeclaration" && declaration.id != null) {
      functions.set(declaration.id.name, declaration);
    }

    if (declaration?.type !== "VariableDeclaration") {
      continue;
    }

    for (const { id, init } of declaration.declarations) {
      const isNamedFunction = init !== null && isFunctionLike(init) && id.type === "Identifier";
      if (isNamedFunction) {
        functions.set(id.name, init);
      }
    }
  }

  return functions;
}
