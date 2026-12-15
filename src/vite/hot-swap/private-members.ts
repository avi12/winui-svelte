import { EditBuffer } from "./edit-buffer.ts";
import { quoted } from "./emit.ts";
import { childrenOf, isSyntaxNode } from "./syntax.ts";
import type { SyntaxNode } from "./syntax.ts";
import type { ESTree } from "vite";

/**
 * Lowers a module's `#private` members, under the dev server only, to
 * properties keyed by registered symbols. A `#name` belongs to the one class
 * evaluation that declared it, so a swapped method could not read it on an
 * object made before the swap; a `Symbol.for` key named after the module, the
 * class and the member is the same one in every evaluation.
 */
const PRIVATE_TYPE = "PrivateIdentifier";
const KEY_LOCAL = "__winuiPrivate";
const KEY_PREFIX = "winui-svelte:private";

// A class's private names, each with the local that holds its symbol.
type Scope = ReadonlyMap<string, string>;

function isClass(node: SyntaxNode): node is SyntaxNode & ESTree.Class {
  return node.type === "ClassDeclaration" || node.type === "ClassExpression";
}

function childOf({ node, key }: {
  node: SyntaxNode;
  key: string;
}) {
  const value = Object.entries(node).find(([name]) => name === key)?.[1];
  return isSyntaxNode(value) ? value : undefined;
}

function privateNameOf(node: SyntaxNode | null | undefined) {
  const isPrivate = node?.type === PRIVATE_TYPE && typeof node.name === "string";
  return isPrivate && typeof node.name === "string" ? node.name : undefined;
}

class Lowering {
  private readonly output: EditBuffer;
  private readonly keys: string[] = [];
  private readonly labels = new Map<string, number>();
  private readonly code: string;
  private readonly id: string;

  constructor({ code, id }: {
    code: string;
    id: string;
  }) {
    this.code = code;
    this.id = id;
    this.output = new EditBuffer(code);
  }

  run(program: ESTree.Program) {
    this.visit({
      node: program,
      scopes: [],
      label: ""
    });

    if (this.keys.length === 0) {
      return null;
    }

    this.output.prepend(`${this.keys.join("\n")}\n`);
    return this.output.result(this.id);
  }

  // `label` is the name of the binding an anonymous class is assigned to.
  private visit({ node, scopes, label }: {
    node: SyntaxNode;
    scopes: readonly Scope[];
    label: string;
  }) {
    const inner = isClass(node) ? [
      this.scopeOf({
        node,
        label: node.id?.name ?? label
      }),
      ...scopes
    ] : scopes;
    this.rewrite({
      node,
      scopes: inner
    });
    for (const child of childrenOf(node)) {
      this.visit({
        node: child,
        scopes: inner,
        label: "id" in node && isNamed(node.id) ? node.id.name : label
      });
    }
  }

  // Two classes of one name in a module are told apart by their order.
  private scopeOf({ node, label }: {
    node: ESTree.Class;
    label: string;
  }) {
    const ordinal = this.labels.get(label) ?? 0;
    this.labels.set(label, ordinal + 1);
    const scope = new Map<string, string>();
    for (const member of node.body.body) {
      const name = privateNameOf(
                     childOf({
        node: member,
        key: "key"
      })
                   );
      const isNew = name !== undefined && !scope.has(name);
      if (!isNew) {
        continue;
      }

      const local = `${KEY_LOCAL}${this.keys.length}`;
      const description = `${KEY_PREFIX}:${this.id}:${label}:${ordinal}:${name}`;
      this.keys.push(`const ${local} = Symbol.for(${quoted(description)});`);
      scope.set(name, local);
    }

    return scope;
  }

  private rewrite({ node, scopes }: {
    node: SyntaxNode;
    scopes: readonly Scope[];
  }) {
    function localOf(name: string) {
      return scopes.find(scope => scope.has(name))?.get(name);
    }

    // `object.#name` and `object?.#name`: the dot goes, the `?.` stays.
    const property = node.type === "MemberExpression" ? childOf({
      node,
      key: "property"
    }) : undefined;
    const propertyName = privateNameOf(property);
    const propertyLocal = propertyName === undefined ? undefined : localOf(propertyName);
    if (property !== undefined && propertyLocal !== undefined) {
      const dot = this.code.lastIndexOf(".", property.start);
      const isOptional = this.code[dot - 1] === "?";
      this.output.overwrite({
        start: dot,
        end: property.end,
        text: isOptional ? `.[${propertyLocal}]` : `[${propertyLocal}]`
      });
      return;
    }

    // A member's own key. The `;` keeps a `[` from reading as an index of the
    // line above in code written without semicolons.
    const key = childOf({
      node,
      key: "key"
    });
    const keyName = privateNameOf(key);
    const keyLocal = keyName === undefined ? undefined : localOf(keyName);
    if (key !== undefined && keyLocal !== undefined) {
      this.output.appendLeft({
        position: node.start,
        text: ";"
      });
      this.output.overwrite({
        start: key.start,
        end: key.end,
        text: `[${keyLocal}]`
      });
      return;
    }

    // `#name in object`.
    const left = childOf({
      node,
      key: "left"
    });
    const leftName = privateNameOf(left);
    const leftLocal = leftName === undefined ? undefined : localOf(leftName);
    if (left !== undefined && leftLocal !== undefined) {
      this.output.overwrite({
        start: left.start,
        end: left.end,
        text: leftLocal
      });
    }
  }
}

function isNamed(value: unknown): value is { name: string } {
  return typeof value === "object" && value !== null && "name" in value && typeof value.name === "string";
}

/**
 * The module with its `#private` members lowered, with its source map; null
 * when it has none.
 * @param options The module's JavaScript, its parsed program and its id.
 */
export function lowerPrivateMembers({ code, program, id }: {
  code: string;
  program: ESTree.Program;
  id: string;
}) {
  return new Lowering({
    code,
    id
  }).run(program);
}
