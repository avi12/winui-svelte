import { isFunctionLike, isMadeByCall } from "./syntax.ts";
import type { ESTree } from "vite";

function isContainer(value: ESTree.Expression) {
  return isMadeByCall(value) || value.type === "ObjectExpression" || value.type === "ArrayExpression";
}

function holdsStatic(member: ESTree.ClassBody["body"][number]) {
  if (member.type === "StaticBlock") {
    return true;
  }

  const isField = member.type === "PropertyDefinition" && member.static;
  const value = isField ? member.value : null;
  return value !== null && !isFunctionLike(value) && isContainer(value);
}

function classOf(statement: ESTree.Program["body"][number]) {
  const isExport = statement.type === "ExportNamedDeclaration" || statement.type === "ExportDefaultDeclaration";
  const declaration = isExport ? statement.declaration : statement;
  const isClass = declaration?.type === "ClassDeclaration" || declaration?.type === "ClassExpression";
  return isClass ? declaration : undefined;
}

/**
 * Says what static state a top-level class holds (a registry on the class),
 * which evaluating the class again would lose.
 * @param program The module's program.
 */
export function staticStateOf(program: ESTree.Program) {
  for (const statement of program.body) {
    const declaration = classOf(statement);
    if (declaration?.body.body.some(holdsStatic) === true) {
      return `class ${declaration.id?.name ?? "default"} holds static state`;
    }
  }

  return undefined;
}
