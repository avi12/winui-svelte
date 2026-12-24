import type { Declaration, SourcePosition } from "#src/css/translate/types.js";

/** The two kinds of block a stylesheet holds. */
export const BlockKind = {
  RULE: "rule",
  AT_RULE: "at-rule"
} as const;

/** A style rule: a selector and its declarations. */
export interface RuleBlock {
  kind: typeof BlockKind.RULE;
  selector: string;
  at: SourcePosition;
  declarations: Declaration[];
  /** Where the rule starts and ends (after its closing brace) in the CSS text. */
  start: number;
  end: number;
  /** The style rules nested in this one; the translator flattens them with `&`. */
  nested: RuleBlock[];
  /** The at-rules nested in this one; their body styles this rule's own selector (`&`). */
  nestedAtRules: AtRuleBlock[];
  /**
   * Set for declarations written after something nested, which CSS Nesting
   * reads as a rule of their own: it stands in `nested` with the selector `&`.
   */
  isBare?: true;
}

/** An at-rule (@media, @import...), with its blocks when it has a body. */
export interface AtRuleBlock {
  kind: typeof BlockKind.AT_RULE;
  name: string;
  prelude: string;
  at: SourcePosition;
  /** Where the at-rule starts and ends in the CSS text. */
  start: number;
  end: number;
  /** Null for an at-rule that ends with `;` (@import). */
  children: Block[] | null;
}

/** One top-level thing in a stylesheet. */
export type Block = RuleBlock | AtRuleBlock;

/** A stylesheet that cannot be read at all, with where it went wrong. */
export class CssSyntaxError extends Error {
  readonly position: SourcePosition;

  constructor(message: string, position: SourcePosition) {
    super(message);
    this.position = position;
  }
}

const NESTING_SELECTOR = "&";
const AT_RULE = /^@(?<name>[\w-]+)(?<prelude>[\s\S]*)$/u;
const quoteCharacters = new Set(["\"", "'"]);
const NEWLINE = "\n";

class Cursor {
  readonly text: string;
  index = 0;
  private readonly lineStarts: number[] = [0];

  constructor(text: string) {
    this.text = text;
    for (let i = 0; i < text.length; i++) {
      const isNewline = text[i] === NEWLINE;
      if (isNewline) {
        this.lineStarts.push(i + 1);
      }
    }
  }

  get isAtEnd() {
    return this.index >= this.text.length;
  }

  positionAt(index: number) {
    let low = 0;
    let high = this.lineStarts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      const isLineStartBeforeIndex = (this.lineStarts[middle] ?? 0) <= index;
      if (isLineStartBeforeIndex) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }

    return {
      line: low + 1,
      column: index - (this.lineStarts[low] ?? 0) + 1
    };
  }

  skipComment() {
    const isComment = this.text.startsWith("/*", this.index);
    if (!isComment) {
      return false;
    }

    const end = this.text.indexOf("*/", this.index + 2);
    this.index = end === -1 ? this.text.length : end + 2;
    return true;
  }

  skipSpace() {
    while (!this.isAtEnd) {
      const character = this.text[this.index] ?? "";
      const isSpace = character.trim() === "";
      if (isSpace) {
        this.index++;
      } else if (!this.skipComment()) {
        return;
      }
    }
  }

  skipString() {
    const quote = this.text[this.index];
    this.index++;
    while (!this.isAtEnd && this.text[this.index] !== quote) {
      const isEscape = this.text[this.index] === "\\";
      this.index += isEscape ? 2 : 1;
    }

    this.index++;
  }
}

const Terminator = {
  OPEN_BRACE: "{",
  CLOSE_BRACE: "}",
  SEMICOLON: ";",
  END: ""
} as const;
type Terminator = (typeof Terminator)[keyof typeof Terminator];

interface Prelude {
  /** Where the prelude starts in the CSS text. */
  start: number;
  text: string;
  at: SourcePosition;
  terminator: Terminator;
}

// Reads up to the next `{`, `;` or `}` outside parentheses and strings,
// without consuming the terminator.
function readPrelude(cursor: Cursor) {
  cursor.skipSpace();
  const start = cursor.index;
  const position = cursor.positionAt(start);
  let depth = 0;
  let text = "";
  while (!cursor.isAtEnd) {
    const character = cursor.text[cursor.index] ?? "";
    const isComment = cursor.text.startsWith("/*", cursor.index);
    if (isComment) {
      cursor.skipComment();
      continue;
    }

    if (quoteCharacters.has(character)) {
      const stringStart = cursor.index;
      cursor.skipString();
      text += cursor.text.slice(stringStart, cursor.index);
      continue;
    }

    const isOpeningParenthesis = character === "(";
    if (isOpeningParenthesis) {
      depth++;
    } else if (character === ")") {
      depth--;
    }

    const isTerminatorCharacter = character === Terminator.OPEN_BRACE
      || character === Terminator.CLOSE_BRACE
      || character === Terminator.SEMICOLON;
    const isTerminator = depth <= 0 && isTerminatorCharacter;
    if (isTerminator) {
      return {
        text: text.trim(),
        start,
        at: position,
        terminator: character
      };
    }

    text += character;
    cursor.index++;
  }

  return {
    text: text.trim(),
    start,
    at: position,
    terminator: Terminator.END
  };
}

function toDeclaration(prelude: Prelude) {
  const colon = prelude.text.indexOf(":");
  const isColonMissing = colon === -1;
  if (isColonMissing) {
    throw new CssSyntaxError(`expected "property: value", found "${prelude.text}"`, prelude.at);
  }

  const property = prelude.text.slice(0, colon).trim();
  const rawValue = prelude.text.slice(colon + 1).trim();
  const importantMatch = /\s*!important$/iu.exec(rawValue);
  const value = importantMatch === null ? rawValue : rawValue.slice(0, importantMatch.index);
  const isCustomProperty = property.startsWith("--");
  return {
    property: isCustomProperty ? property : property.toLowerCase(),
    value,
    isImportant: importantMatch !== null,
    at: prelude.at
  };
}

function atRule({ prelude, children, end }: {
  prelude: Prelude;
  children: Block[] | null;
  end: number;
}) {
  const { name = "", prelude: rest = prelude.text.slice(1) } = AT_RULE.exec(prelude.text)?.groups ?? {};
  return {
    kind: BlockKind.AT_RULE,
    name: name.toLowerCase(),
    prelude: rest.trim().replaceAll(/\s+/gu, " "),
    at: prelude.at,
    start: prelude.start,
    end,
    children
  } satisfies AtRuleBlock;
}

function ruleBlock(prelude: Prelude) {
  return {
    kind: BlockKind.RULE,
    selector: prelude.text,
    at: prelude.at,
    start: prelude.start,
    end: prelude.start,
    declarations: [],
    nested: [],
    nestedAtRules: []
  } satisfies RuleBlock;
}

// Where the next declaration of a rule goes: the rule itself, or after something nested a bare rule of its own.
function declarationHolder({ block, prelude }: {
  block: RuleBlock;
  prelude: Prelude;
}) {
  const { nested, nestedAtRules } = block;
  const isFirst = nested.length === 0 && nestedAtRules.length === 0;
  if (isFirst) {
    return block;
  }

  const last = nested.at(-1);
  const isOpen = last?.isBare === true && nestedAtRules.every(({ start }) => start < last.start);
  if (isOpen) {
    return last;
  }

  const bare = {
    ...ruleBlock({
      ...prelude,
      text: NESTING_SELECTOR
    }),
    isBare: true
  } satisfies RuleBlock;
  nested.push(bare);
  return bare;
}

// After the `{` of a style rule.
function readRuleBody({ cursor, block }: {
  cursor: Cursor;
  block: RuleBlock;
}) {
  while (!cursor.isAtEnd) {
    const prelude = readPrelude(cursor);
    cursor.index++;

    const isNestedRule = prelude.terminator === Terminator.OPEN_BRACE;
    const isNestedAtRule = isNestedRule && prelude.text.startsWith("@");
    if (isNestedAtRule) {
      const body = ruleBlock({
        ...prelude,
        text: NESTING_SELECTOR
      });
      readRuleBody({
        cursor,
        block: body
      });
      body.end = cursor.index;
      block.nestedAtRules.push(
        atRule({
          prelude,
          children: [body],
          end: cursor.index
        })
      );
      continue;
    }

    if (isNestedRule) {
      const child = ruleBlock(prelude);
      readRuleBody({
        cursor,
        block: child
      });
      child.end = cursor.index;
      block.nested.push(child);
      continue;
    }

    const isStatement = prelude.text.startsWith("@");
    const hasText = prelude.text !== "";
    if (isStatement) {
      block.nestedAtRules.push(
        atRule({
          prelude,
          children: null,
          end: cursor.index
        })
      );
    } else if (hasText) {
      const holder = declarationHolder({
        block,
        prelude
      });
      holder.declarations.push(toDeclaration(prelude));
      holder.end = cursor.index;
    }

    const isRuleEnd = prelude.terminator === Terminator.CLOSE_BRACE;
    if (isRuleEnd) {
      return;
    }
  }
}

// The rule, or at-rule with its own blocks, a prelude opens; null for a prelude that opens none.
function blockOf({ cursor, prelude }: {
  cursor: Cursor;
  prelude: Prelude;
}) {
  const isBlock = prelude.terminator === Terminator.OPEN_BRACE;
  const isAtRule = prelude.text.startsWith("@");
  if (isAtRule) {
    const children = isBlock ? readBlocks({
      cursor,
      isNested: true
    }) : null;
    return atRule({
      prelude,
      children,
      end: cursor.index
    });
  }

  if (!isBlock) {
    return null;
  }

  const block = ruleBlock(prelude);
  readRuleBody({
    cursor,
    block
  });
  block.end = cursor.index;
  return block;
}

function readBlocks({ cursor, isNested }: {
  cursor: Cursor;
  isNested: boolean;
}) {
  const blocks: Block[] = [];
  let body: RuleBlock | null = null;
  while (!cursor.isAtEnd) {
    const prelude = readPrelude(cursor);
    const isClose = prelude.terminator === Terminator.CLOSE_BRACE;
    const isStray = isClose && !isNested;
    if (isStray) {
      throw new CssSyntaxError("unexpected }", prelude.at);
    }

    cursor.index++;
    const block: Block | null = blockOf({
      cursor,
      prelude
    });
    const isDeclaration = block === null && isNested && prelude.text !== "";
    if (isDeclaration) {
      // What an at-rule holds beside rules (`@font-face`, `@styleset`) is read as one rule body
      const isFirst = body === null;
      body ??= ruleBlock({
        ...prelude,
        text: NESTING_SELECTOR
      });
      body.declarations.push(toDeclaration(prelude));
      body.end = cursor.index;
      blocks.push(...isFirst ? [body] : []);
    }

    blocks.push(...block === null ? [] : [block]);

    if (isClose) {
      return blocks;
    }
  }

  return blocks;
}

/**
 * Reads the CSS Svelte emits for a component into rules and at-rules, with
 * the 1-based line and column of every declaration. Only what a stylesheet
 * written for a component can hold: style rules, at-rules, declarations
 * and comments, with style rules nested in one another. What an at-rule means
 * is the caller's to say, with the position this gives it.
 */
export function parseCss(css: string) {
  return readBlocks({
    cursor: new Cursor(css),
    isNested: false
  });
}
