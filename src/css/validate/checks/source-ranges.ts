import { templateAst } from "#src/css/parse/syntax/template-ast.js";
import type { Block } from "#src/css/parse/syntax/parser.js";
import type { Located } from "./markup-declarations.ts";
import { BlockKind } from "#src/css/parse/syntax/parser.js";


export const DECLARATION_START = /^[\w-]+\s*:/u;

export const NOT_NEWLINE = /[^\n]/gu;

/** The part of a component that is its style element. */
export function styleRange({ source, filename }: {
  source: string;
  filename: string;
}) {
  const isStylesheet = filename.endsWith(".css");
  if (isStylesheet) {
    return {
      start: 0,
      end: source.length
    };
  }

  try {
    const content = templateAst(source).css?.content;
    return content === undefined ? null : {
      start: content.start,
      end: content.end
    };
  } catch {
    return null;
  }
}

/** The offset of a line and column. */
export function offsetOf({ source, line, column }: {
  source: string;
  line: number;
  column: number;
}) {
  let offset = column - 1;
  for (const text of source.split("\n").slice(0, line - 1)) {
    offset += text.length + 1;
  }

  return offset;
}

// Up to the `;` or `}` that ends a declaration, or the `{` that opens a block.
/** Where a declaration ends. */
export function declarationEnd({ source, start }: {
  source: string;
  start: number;
}) {
  let depth = 0;
  let end = start;
  while (end < source.length) {
    const character = source[end];
    depth += character === "(" ? 1 : 0;
    depth -= character === ")" ? 1 : 0;
    const isEnd = depth <= 0 && (character === ";" || character === "}" || character === "{");
    if (isEnd) {
      return end;
    }

    end++;
  }

  return end;
}

/** The declarations written in a style. */
export function declarationsOf({ blocks, source }: {
  blocks: Block[];
  source: string;
}) {
  const located: Located[] = [];
  const pending = [...blocks];
  for (const block of pending) {
    const isRule = block.kind === BlockKind.RULE;
    const declarations = isRule ? block.declarations : [];
    for (const declaration of declarations) {
      const start = offsetOf({
        source,
        line: declaration.at.line,
        column: declaration.at.column
      });
      located.push({
        property: declaration.property,
        value: declaration.value,
        start,
        valueStart: source.indexOf(declaration.value, source.indexOf(":", start) + 1)
      });
    }

    const isConditional = !isRule && CONDITION_AT_RULES.has(block.name);
    if (isConditional) {
      const start = offsetOf({
        source,
        line: block.at.line,
        column: block.at.column
      });
      located.push({
        property: `@${block.name}`,
        value: source.slice(
          start, declarationEnd({
            source,
            start
          })
        ),
        start,
        valueStart: start
      });
    }

    pending.push(...(isRule ? block.nested : block.children ?? []));
  }

  return located;
}


const CONDITION_AT_RULES = new Set(["media", "container", "supports"]);
