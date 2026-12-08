import { spanOf } from "./node-span.ts";
import { TraySvelteError } from "./tray-svelte-error.ts";
import type { AST } from "svelte/compiler";
import type { MenuComponent } from "#src/vite/entrypoints/tray/lower-menu-markup.js";

/** What lowering a menu needs to know. */
export interface MarkupContext {
  readonly source: string;
  readonly file: string;

  /** The menu component each imported local name stands for. */
  readonly components: ReadonlyMap<string, MenuComponent>;

  /** The identifier the generated code reaches `MenuItemKind` by. */
  readonly kindName: string;
}

const PLAIN_KEY = /^[A-Za-z_$][\w$]*$/u;

const TEMPLATE_ESCAPE = /[\\`]|\$\{/gu;

/** A compile error that points at the node. */
export function errorAt({ context, offset, construct, reason }: {
  context: MarkupContext;
  offset: number;
  construct: string;
  reason: string;
}) {
  return new TraySvelteError({
    file: context.file,
    source: context.source,
    offset,
    construct,
    reason
  });
}

/** The source text of a node. */
export function textOf({ context, node }: {
  context: MarkupContext;
  node: { readonly type: string };
}) {
  const { start, end } = spanOf(node);
  const text = context.source.slice(start, end);
  return node.type === "SequenceExpression" ? `(${text})` : text;
}

function templateOf({ context, parts }: {
  context: MarkupContext;
  parts: readonly (AST.Text | AST.ExpressionTag)[];
}) {
  const [only] = parts;
  const isPlainText = parts.length === 1 && only?.type === "Text";
  if (isPlainText) {
    return JSON.stringify(only.data);
  }

  const inner = parts.map(part => {
    const isText = part.type === "Text";
    if (isText) {
      return part.data.replaceAll(TEMPLATE_ESCAPE, match => `\\${match}`);
    }

    return `\${${textOf({
      context,
      node: part.expression
    })}}`;
  });
  return `\`${inner.join("")}\``;
}

/** The JavaScript expression of an attribute's value. */
export function valueOf({ context, attribute }: {
  context: MarkupContext;
  attribute: AST.Attribute;
}) {
  const { value } = attribute;
  const isFlag = value === true;
  if (isFlag) {
    return "true";
  }

  if (Array.isArray(value)) {
    return templateOf({
      context,
      parts: value
    });
  }

  return textOf({
    context,
    node: value.expression
  });
}

/** The property name as an object key. */
export function keyOf(name: string) {
  return PLAIN_KEY.test(name) ? name : JSON.stringify(name);
}
