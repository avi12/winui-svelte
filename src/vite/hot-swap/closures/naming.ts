import type { Analysis } from "./analysis.ts";
import { childOf, fieldOf, identifierName, isFlagged, stringOf } from "./nodes.ts";
import { ContextKind } from "./scope-types.ts";
import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";

const SEPARATOR = ">";
const ANONYMOUS = "~";
const RETURNED = "return";
const OBJECT = "object";
const ANONYMOUS_CLASS = "class";
const PROPERTY_SEPARATOR = ".";
const COMPUTED = "[computed]";

function keyText(member: SyntaxNode) {
  const key = childOf({
    node: member,
    key: "key"
  });
  if (key === undefined) {
    return undefined;
  }

  const isComputed = isFlagged({
    node: member,
    key: "computed"
  });
  const literal = fieldOf({
    node: key,
    key: "value"
  });
  const isLiteral = typeof literal === "string" || typeof literal === "number";
  if (isComputed) {
    return COMPUTED;
  }

  if (key.type === "Identifier") {
    return identifierName(key);
  }

  return isLiteral ? String(literal) : undefined;
}

/**
 * The names closures are known by: a stable id per site, made of the names of
 * what encloses it, and the name a function takes from where it is written.
 */
export class SiteNames {
  private readonly analysis: Analysis;
  private readonly paths = new Map<SyntaxNode, string>();
  private readonly taken = new Set<string>();
  private readonly anonymous = new Map<string, number>();

  constructor(analysis: Analysis) {
    this.analysis = analysis;
  }

  /** The id of the site `node`, unique in the module. */
  idOf(node: SyntaxNode) {
    const lineage: SyntaxNode[] = [];
    for (let current: SyntaxNode | undefined = node; current !== undefined && !this.paths.has(current); current = this.enclosingOf(current)) {
      lineage.push(current);
    }

    for (const item of lineage.reverse()) {
      this.register(item);
    }

    return this.paths.get(node) ?? "";
  }

  /** The name a function written at `node` takes from its place, or an empty string. */
  nameOf(node: SyntaxNode) {
    const parent = this.analysis.parents.get(node);
    if (parent === undefined) {
      return "";
    }

    switch (parent.type) {
      case "VariableDeclarator":
        return identifierName(
                 childOf({
          node: parent,
          key: "id"
        })
               ) ?? "";
      case "AssignmentExpression":
      case "AssignmentPattern":
        return this.targetName(
                 childOf({
          node: parent,
          key: "left"
        })
               );
      case "Property":
      case "PropertyDefinition":
      case "MethodDefinition":
        return keyText(parent) ?? "";
      default:
        return "";
    }
  }

  private enclosingOf(node: SyntaxNode) {
    const outer = this.analysis.contexts.get(node)?.parent;
    return outer === null || outer === undefined || outer.kind === ContextKind.PROGRAM ? undefined : outer.node;
  }

  private register(node: SyntaxNode) {
    const owner = this.analysis.parents.get(node);
    const fieldPath = owner?.type === "PropertyDefinition" ? this.paths.get(owner) : undefined;
    if (fieldPath !== undefined) {
      this.paths.set(node, fieldPath);
      return;
    }

    const outer = this.enclosingOf(node);
    const base = outer === undefined ? "" : this.paths.get(outer) ?? "";
    const segment = this.segmentOf(node);
    const text = segment.length === 0 ? this.nextAnonymous(base) : segment;
    this.paths.set(node, this.unique(base.length === 0 ? text : `${base}${SEPARATOR}${text}`));
  }

  private nextAnonymous(base: string) {
    const ordinal = this.anonymous.get(base) ?? 0;
    this.anonymous.set(base, ordinal + 1);
    return `${ANONYMOUS}${ordinal}`;
  }

  private unique(id: string) {
    let candidate = id;
    for (let copy = 1; this.taken.has(candidate); copy += 1) {
      candidate = `${id}#${copy}`;
    }

    this.taken.add(candidate);
    return candidate;
  }

  private targetName(target: SyntaxNode | undefined) {
    if (target?.type === "MemberExpression") {
      return identifierName(
               childOf({
        node: target,
        key: "property"
      })
             ) ?? "";
    }

    return identifierName(target) ?? "";
  }

  // The part of the id this node adds: its name, or an empty string for none.
  private segmentOf(node: SyntaxNode) {
    const parent = this.analysis.parents.get(node);
    const key = parent === undefined ? undefined : keyText(parent);
    if (node.type === "PropertyDefinition") {
      return `${this.classNameOf(node)}${SEPARATOR}${keyText(node) ?? ""}`;
    }

    if (node.type === "StaticBlock") {
      return `${this.classNameOf(node)}${SEPARATOR}static`;
    }

    switch (parent?.type) {
      case "MethodDefinition":
        return `${this.classNameOf(parent)}${SEPARATOR}${this.accessorPrefix(parent)}${key ?? ""}`;
      case "Property":
        return `${this.objectLabel(this.analysis.parents.get(parent))}${PROPERTY_SEPARATOR}${key ?? ""}`;
      default:
    }

    const own = identifierName(
                  childOf({
      node,
      key: "id"
    })
                );
    return own ?? this.nameOf(node);
  }

  private accessorPrefix(member: SyntaxNode) {
    const kind = stringOf({
      node: member,
      key: "kind"
    });
    return kind === "get" || kind === "set" ? `${kind} ` : "";
  }

  private classNameOf(member: SyntaxNode) {
    const body = this.analysis.parents.get(member);
    const owner = body === undefined ? undefined : this.analysis.parents.get(body);
    const own = owner === undefined ? undefined : identifierName(
                                                    childOf({
      node: owner,
      key: "id"
    })
                                                  );
    const declarator = owner === undefined ? undefined : this.analysis.parents.get(owner);
    const named = declarator?.type === "VariableDeclarator" ? identifierName(
                                                                childOf({
      node: declarator,
      key: "id"
    })
                                                              ) : undefined;
    return own ?? named ?? ANONYMOUS_CLASS;
  }

  // What an object literal is called: the name it is assigned to, `return`, or the path of keys it is nested under.
  private objectLabel(object: SyntaxNode | undefined) {
    const keys: string[] = [];
    let current = object;
    for (let parent = current === undefined ? undefined : this.analysis.parents.get(current); parent?.type === "Property"; parent = current === undefined ? undefined : this.analysis.parents.get(current)) {
      keys.unshift(keyText(parent) ?? "");
      current = this.analysis.parents.get(parent);
    }

    const holder = current === undefined ? undefined : this.analysis.parents.get(current);
    return [this.holderLabel(holder), ...keys].join(PROPERTY_SEPARATOR);
  }

  private holderLabel(holder: SyntaxNode | undefined) {
    switch (holder?.type) {
      case "VariableDeclarator":
        return identifierName(
                 childOf({
          node: holder,
          key: "id"
        })
               ) ?? OBJECT;
      case "ReturnStatement":
      case "ArrowFunctionExpression":
        return RETURNED;
      case "AssignmentExpression":
        return this.targetName(
                 childOf({
          node: holder,
          key: "left"
        })
               ) || OBJECT;
      default:
        return OBJECT;
    }
  }
}
