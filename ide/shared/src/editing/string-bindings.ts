import type { AST } from "svelte/compiler";

type Statement = AST.Script["content"]["body"][number];
type Declaration = Extract<Statement, { type: "VariableDeclaration" }>["declarations"][number];
type Value = NonNullable<Declaration["init"]>;

const STATE_RUNES = new Set(["$state", "$derived"]);
const PROPS_RUNE = "$props";

// The string a value is, when it is one without running anything: a literal, a template without holes, either of them
// in `$state(...)` or `$derived(...)`
function stringOf(value: Value | null | undefined) {
  const isRune =
    value?.type === "CallExpression" && value.callee.type === "Identifier" && STATE_RUNES.has(value.callee.name);
  const [argument] = isRune ? value.arguments : [];
  const node = isRune ? argument : value;
  if (node?.type === "Literal") {
    return typeof node.value === "string" ? node.value : undefined;
  }

  const isPlainTemplate = node?.type === "TemplateLiteral" && node.expressions.length === 0;
  return isPlainTemplate ? (node.quasis[0]?.value.cooked ?? undefined) : undefined;
}

function bindDeclarator({ declarator, bindings }: { declarator: Declaration; bindings: Map<string, string> }) {
  const { id, init } = declarator;
  if (id.type === "Identifier") {
    const value = stringOf(init);
    if (value !== undefined) {
      bindings.set(id.name, value);
    }

    return;
  }

  const isProps =
    id.type === "ObjectPattern" &&
    init?.type === "CallExpression" &&
    init.callee.type === "Identifier" &&
    init.callee.name === PROPS_RUNE;
  if (!isProps) {
    return;
  }

  for (const property of id.properties) {
    const target = property.type === "Property" ? property.value : undefined;
    if (target?.type !== "AssignmentPattern" || target.left.type !== "Identifier") {
      continue;
    }

    const value = stringOf(target.right);
    if (value !== undefined) {
      bindings.set(target.left.name, value);
    }
  }
}

/**
 * The names a parsed Svelte file's scripts bind, at their top level, to a string known without running it, as the
 * compiler read them.
 * @example
 * stringBindingsOf(parse('<script>const icon = "Save";</script>', { modern: true })).get("icon"); // "Save"
 * stringBindingsOf(parse("<p />", { modern: true })).size; // 0
 * stringBindingsOf(parse("<script>let n = 1;</script>", { modern: true })).has("n"); // false
 */
export function stringBindingsOf(root: AST.Root) {
  const bindings = new Map<string, string>();
  for (const script of [root.module, root.instance]) {
    for (const statement of script?.content.body ?? []) {
      const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
      for (const declarator of declaration?.type === "VariableDeclaration" ? declaration.declarations : []) {
        bindDeclarator({
          declarator,
          bindings
        });
      }
    }
  }

  return bindings;
}
