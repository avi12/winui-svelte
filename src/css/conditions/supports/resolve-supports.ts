import { type ProblemsOf, supportsHolds } from "./supports.ts";
import type { AtRuleBlock, Block } from "#src/css/parse/syntax/parser.js";
import { BlockKind, CssSyntaxError, parseCss } from "#src/css/parse/syntax/parser.js";

// An `@supports` is answered before anything else reads the stylesheet: what
// holds loses its at-rule and keeps its rules, what does not is blanked. The
// text keeps its length and its lines, so every position still points at what
// the author wrote.

const AT_SUPPORTS = "@supports";
const SUPPORTS = "supports";
const NOT_NEWLINE = /[^\n]/gu;
const COMMENT_START = "/*";
const COMMENT_END = "*/";
const ENDS_DECLARATION = /[;{}]$/u;
const COMMENTS = /\/\*[\s\S]*?\*\//gu;

/** An `@supports` whose condition cannot be read, and where it starts. */
interface SupportsProblem {
  readonly message: string;
  readonly offset: number;
}

interface Mask {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

// The offset after the token at `index`: a comment and a string are one token.
function nextIndex({ css, index }: {
  css: string;
  index: number;
}) {
  const isComment = css.startsWith(COMMENT_START, index);
  if (isComment) {
    const end = css.indexOf(COMMENT_END, index + COMMENT_START.length);
    return end === -1 ? css.length : end + COMMENT_END.length;
  }

  const character = css[index] ?? "";
  const isString = character === "\"" || character === "'";
  const closing = isString ? css.indexOf(character, index + 1) : index;
  return closing === -1 ? css.length : closing + 1;
}

// Where the block of the at-rule at `start` opens.
function openingBrace({ css, start }: {
  css: string;
  start: number;
}) {
  let index = start;
  while (index < css.length && css[index] !== "{") {
    index = nextIndex({
      css,
      index
    });
  }

  return index;
}

function blanked({ css, start, end }: {
  css: string;
  start: number;
  end: number;
}) {
  return {
    start,
    end,
    text: css.slice(start, end).replaceAll(NOT_NEWLINE, " ")
  } satisfies Mask;
}

// The two ends of an at-rule whose body stays: a declaration that ends with the block ends with a `;` instead.
function unwrapped({ css, block, isInRule }: {
  css: string;
  block: AtRuleBlock;
  isInRule: boolean;
}) {
  const open = openingBrace({
    css,
    start: block.start
  });
  const close = block.end - 1;
  const body = css.slice(open + 1, close).replaceAll(COMMENTS, "").trim();
  const isOpenDeclaration = isInRule && body !== "" && !ENDS_DECLARATION.test(body);
  return [
    blanked({
      css,
      start: block.start,
      end: open + 1
    }),
    {
      start: close,
      end: block.end,
      text: isOpenDeclaration ? ";" : " "
    }
  ] satisfies Mask[];
}

interface Located {
  readonly block: AtRuleBlock;
  readonly isInRule: boolean;
}

// The blocks one level down, each with whether a style rule is around it.
function inner({ block, isInRule }: {
  block: Block;
  isInRule: boolean;
}) {
  const isRule = block.kind === BlockKind.RULE;
  return isRule ? [...block.nested, ...block.nestedAtRules].map(child => ({
    block: child,
    isInRule: true
  })) : (block.children ?? []).map(child => ({
    block: child,
    isInRule
  }));
}

function blocksOf(css: string) {
  try {
    return parseCss(css);
  } catch (error) {
    if (!(error instanceof CssSyntaxError)) {
      throw error;
    }

    return [];
  }
}

// What one `@supports` becomes, or why it cannot be read.
function resolveBlock({ css, located, problemsOf }: {
  css: string;
  located: Located;
  problemsOf: ProblemsOf;
}) {
  const { block, isInRule } = located;
  const isHeld = supportsHolds({
    condition: block.prelude,
    problemsOf
  });
  const isUnreadable = isHeld === null || block.children === null;
  if (isUnreadable) {
    return {
      isHeld: false,
      masks: [],
      problems: [{
        message: `@supports ${block.prelude}: write a condition and a block, such as @supports (display: grid) { ... } or @supports selector(:hover) { ... }`,
        offset: block.start
      } satisfies SupportsProblem]
    };
  }

  return {
    isHeld,
    problems: [],
    masks: isHeld ? unwrapped({
      css,
      block,
      isInRule
    }) : [blanked({
      css,
      start: block.start,
      end: block.end
    })]
  };
}

/**
 * Answers every `@supports` of a stylesheet, wherever it is nested, with what
 * the build says of it (`problemsOf`): the rules of a condition that holds stay,
 * the others are blanked. Positions are untouched.
 */
export function resolveSupports({ css, problemsOf }: {
  css: string;
  problemsOf: ProblemsOf;
}) {
  const problems: SupportsProblem[] = [];
  const masks: Mask[] = [];
  const isConditional = css.toLowerCase().includes(AT_SUPPORTS);
  const pending = (isConditional ? blocksOf(css) : []).map(block => ({
    block,
    isInRule: false
  }));
  for (let current = pending.shift(); current !== undefined; current = pending.shift()) {
    const { block, isInRule } = current;
    const isSupports = block.kind === BlockKind.AT_RULE && block.name === SUPPORTS;
    const resolved = isSupports ? resolveBlock({
      css,
      located: {
        block,
        isInRule
      },
      problemsOf
    }) : null;
    masks.push(...resolved?.masks ?? []);
    problems.push(...resolved?.problems ?? []);

    const isRead = resolved?.isHeld ?? true;
    pending.push(
      ...isRead ? inner({
      block,
      isInRule
    }) : []
    );
  }

  let resolved = css;
  for (const { start, end, text } of masks) {
    resolved = resolved.slice(0, start) + text + resolved.slice(end);
  }

  return {
    css: resolved,
    problems
  };
}
