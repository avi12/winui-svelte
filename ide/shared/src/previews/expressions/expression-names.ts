import { type ExpressionNode, expressionNodes, fieldNode } from "winui-svelte-ide/previews/expressions/expression-ast.ts";

/** A name written in an expression, and where. */
export interface NameSpot {
  name: string;
  /** The offset of its first character in the expression. */
  start: number;
  end: number;
}

function identifierName(node: ExpressionNode | undefined) {
  const name = node?.fields.get("name");
  return node?.type === "Identifier" && typeof name === "string" ? name : undefined;
}

// The name a member is asked for: after the dot, or in the brackets as a string when `isIndexed` allows it
function memberName({ member, isIndexed }: { member: ExpressionNode; isIndexed: boolean }) {
  const property = fieldNode({
    node: member,
    key: "property"
  });
  if (property === undefined) {
    return undefined;
  }

  const name = identifierName(property);
  if (member.fields.get("computed") !== true) {
    return name === undefined
      ? undefined
      : ({
          name,
          start: property.start,
          end: property.end
        } satisfies NameSpot);
  }

  const value = property.fields.get("value");
  const isString = isIndexed && property.type === "Literal" && typeof value === "string";
  return isString
    ? ({
        name: value,
        start: property.start + 1,
        end: property.end - 1
      } satisfies NameSpot)
    : undefined;
}

/**
 * The variables an expression refers to, outside its strings and not a property of something (`a.icon`) or an object key.
 * @example
 * identifiersOf("on ? icon : 'text'").map(spot => spot.name); // ["on", "icon"]
 * identifiersOf("a.icon").map(spot => spot.name); // ["a"]
 * identifiersOf("{ icon: 1 }"); // []
 */
export function identifiersOf(expression: string) {
  return expressionNodes(expression).flatMap(node => {
    const name = identifierName(node);
    return name === undefined
      ? []
      : [
          {
            name,
            start: node.start,
            end: node.end
          } satisfies NameSpot
        ];
  });
}

/**
 * The members of one of the library's enums an expression writes, as `Enum.Name`, and `Enum["Name"]` when
 * `isIndexed`, with where the member's name sits.
 * @example
 * enumMembersOf({ expression: "FluentGlyph.Save", enumName: "FluentGlyph", isIndexed: true })[0]?.name; // "Save"
 * enumMembersOf({ expression: "FluentGlyph['Save']", enumName: "FluentGlyph", isIndexed: false }); // []
 * enumMembersOf({ expression: "Other.Save", enumName: "FluentGlyph", isIndexed: true }); // []
 */
export function enumMembersOf({
  expression,
  enumName,
  isIndexed
}: {
  expression: string;
  enumName: string;
  isIndexed: boolean;
}) {
  return expressionNodes(expression).flatMap(node => {
    const isEnum =
      node.type === "MemberExpression" &&
      identifierName(
        fieldNode({
          node,
          key: "object"
        })
      ) === enumName;
    const member = isEnum
      ? memberName({
          member: node,
          isIndexed
        })
      : undefined;
    return member === undefined ? [] : [member];
  });
}
