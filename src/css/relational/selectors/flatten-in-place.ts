import { type AtRuleBlock, type Block, BlockKind, type RuleBlock } from "#src/css/parse/syntax/parser.js";
import { flattenNestedSelector } from "#src/css/parse/selectors/nesting.js";
import type { Edit } from "#src/css/relational/style-edits.js";

// CSS Nesting written out where it stands: a rule is closed before what is
// nested in it and opened again after, so every declaration keeps its line, its
// at-rules and its place in the cascade.

const COMMENT = /\/\*[\s\S]*?\*\//gu;
const OPEN = "{";
const CLOSE = "}";
const QUOTES: ReadonlySet<string> = new Set(["\"", "'"]);

/** What writing nested rules out needs: the CSS, where it starts in the source, and what a selector becomes. */
interface Flattening {
  readonly css: string;
  readonly cssStart: number;
  resolve(selector: string): string;
}

/** The index of the `{` that opens the block whose prelude starts at `start`. */
export function openBraceAfter({ css, start }: {
  css: string;
  start: number;
}) {
  let index = start;
  let quote = "";
  while (index < css.length) {
    const character = css.charAt(index);
    const isComment = quote === "" && css.startsWith("/*", index);
    if (isComment) {
      index = css.indexOf("*/", index) + 2;
      continue;
    }

    const isOpen = character === OPEN && quote === "";
    if (isOpen) {
      return index;
    }

    if (QUOTES.has(character)) {
      const isEnd = quote === character;
      quote = isEnd ? "" : quote || character;
    }

    index++;
  }

  return css.length;
}

function isBlank(text: string) {
  return text.replaceAll(COMMENT, "").trim() === "";
}

function nestedOf({ nested, nestedAtRules }: RuleBlock) {
  return [...nested, ...nestedAtRules].toSorted((first, second) => first.start - second.start);
}

function edit({ flattening, start, end = start, text }: {
  flattening: Flattening;
  start: number;
  end?: number;
  text: string;
}) {
  return {
    start: flattening.cssStart + start,
    end: flattening.cssStart + end,
    text
  } satisfies Edit;
}

// An at-rule inside a rule: its own declarations are the rule's, inside the at-rule.
function atRuleEdits({ flattening, block, selector }: {
  flattening: Flattening;
  block: AtRuleBlock;
  selector: string;
}) {
  const open = openBraceAfter({
    css: flattening.css,
    start: block.start
  });
  return (block.children ?? []).filter(child => child.kind === BlockKind.RULE).flatMap(body => {
    const edits: readonly Edit[] = bodyEdits({
      flattening,
      rule: body,
      selector,
      open: {
        start: open + 1,
        end: open + 1
      },
      close: {
        start: block.end - 1,
        end: block.end - 1
      }
    });
    return edits;
  });
}

interface Span {
  readonly start: number;
  readonly end: number;
}

// The body between `open` and `close`, each run of declarations a rule of its own and what is nested beside it.
function bodyEdits({ flattening, rule, selector, open, close }: {
  flattening: Flattening;
  rule: RuleBlock;
  selector: string;
  /** What the rule's selector and brace are written over; empty where the source has none. */
  open: Span;
  close: Span;
}) {
  const children = nestedOf(rule).filter(child => child.kind === BlockKind.AT_RULE || child.isBare !== true);
  const edits: Edit[] = children.flatMap(child => (child.kind === BlockKind.RULE ? ruleEdits({
    flattening,
    rule: child,
    selector: flattenNestedSelector({
      parent: selector,
      child: child.selector
    })
  }) : atRuleEdits({
    flattening,
    block: child,
    selector
  })));
  const head = `${flattening.resolve(selector)} ${OPEN}`;
  let from = open;
  for (const to of [...children.map(({ start, end }) => ({
    start,
    end: start,
    next: {
      start: end,
      end
    }
  })), {
    ...close,
    next: close
  }]) {
    const hasDeclarations = !isBlank(flattening.css.slice(from.end, to.start));
    edits.push(
      edit({
        flattening,
        ...from,
        text: hasDeclarations ? head : ""
      }),
      edit({
        flattening,
        start: to.start,
        end: to.end,
        text: hasDeclarations ? ` ${CLOSE} ` : ""
      })
    );
    from = to.next;
  }

  return edits;
}

function ruleEdits({ flattening, rule, selector }: {
  flattening: Flattening;
  rule: RuleBlock;
  selector: string;
}) {
  return bodyEdits({
    flattening,
    rule,
    selector,
    open: {
      start: rule.start,
      end: openBraceAfter({
        css: flattening.css,
        start: rule.start
      }) + 1
    },
    close: {
      start: rule.end - 1,
      end: rule.end
    }
  });
}

/** The edits that write a rule and everything nested in it out as rules of their own, in place. */
export function flattenInPlace({ rule, selector, ...flattening }: Flattening & {
  rule: RuleBlock;
  /** The rule's full selector: its own, or under the root of an `@scope`. */
  selector: string;
}) {
  return ruleEdits({
    flattening,
    rule,
    selector
  }).filter(({ start, end, text }) => start !== end || text !== "");
}

/** Every selector a rule and what is nested in it stand for, written out. */
export function selectorsIn({ rule, selector }: {
  rule: RuleBlock;
  selector: string;
}) {
  const bodies: readonly Block[] = rule.nestedAtRules.flatMap(({ children }) => children ?? []);
  const nested = [
    ...rule.nested.map(child => ({
      rule: child,
      selector: flattenNestedSelector({
        parent: selector,
        child: child.selector
      })
    })),
    ...bodies.filter(child => child.kind === BlockKind.RULE).map(child => ({
      rule: child,
      selector
    }))
  ];
  return [selector, ...nested.flatMap(child => {
    const inner: readonly string[] = selectorsIn(child);
    return inner;
  })];
}
