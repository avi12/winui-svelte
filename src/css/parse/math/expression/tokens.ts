import { matchingParenthesis } from "#src/css/parse/syntax/split.js";

/** What a part of a math expression is. */
export const TokenKind = {
  NUMBER: "number",
  WORD: "word",
  CALL: "call",
  OPERATOR: "operator",
  OPEN: "open",
  CLOSE: "close"
} as const;

/** One part of a math expression; a function call is one, with its arguments as text. */
export type Token =
  | {
    kind: typeof TokenKind.NUMBER;
    amount: number;
    unit: string;
  }
  | {
    kind: typeof TokenKind.WORD;
    word: string;
  }
  | {
    kind: typeof TokenKind.CALL;
    name: string;
    argumentsText: string;
  }
  | {
    kind: typeof TokenKind.OPERATOR;
    operator: string;
  }
  | {
    kind: typeof TokenKind.OPEN | typeof TokenKind.CLOSE;
  };

const NUMBER = /[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?/iuy;
const UNIT = /[a-z]+|%/iuy;
const WORD = /-?[a-z_][\w-]*/iuy;
const SPACE = /\s*/uy;
// A sum's sign stands between spaces, as CSS asks: `1px -2px` is two values
const OPERATOR = /(?<=\s)[+-](?=\s)|[*/]/uy;
const BRACKETS = new Map([
  ["(", TokenKind.OPEN],
  [")", TokenKind.CLOSE]
] as const);

function readAt({ pattern, text, index }: {
  pattern: RegExp;
  text: string;
  index: number;
}) {
  pattern.lastIndex = index;
  return pattern.exec(text)?.[0] ?? "";
}

interface Place {
  text: string;
  index: number;
}

function wordAt({ text, index }: Place) {
  const word = readAt({
    pattern: WORD,
    text,
    index
  });
  const open = index + word.length;
  const isCall = text.charAt(open) === "(";
  if (!isCall) {
    return {
      token: {
        kind: TokenKind.WORD,
        word: word.toLowerCase()
      },
      end: open
    } as const;
  }

  const close = matchingParenthesis({
    text,
    open
  });
  return {
    token: {
      kind: TokenKind.CALL,
      name: word.toLowerCase(),
      argumentsText: text.slice(open + 1, close)
    },
    end: close + 1
  } as const;
}

function numberAt({ text, index }: Place) {
  const digits = readAt({
    pattern: NUMBER,
    text,
    index
  });
  const unit = readAt({
    pattern: UNIT,
    text,
    index: index + digits.length
  });
  return digits === "" ? null : {
    token: {
      kind: TokenKind.NUMBER,
      amount: Number(digits),
      unit
    },
    end: index + digits.length + unit.length
  } as const;
}

function symbolAt({ text, index }: Place) {
  const operator = readAt({
    pattern: OPERATOR,
    text,
    index
  });
  const hasOperator = operator !== "";
  if (hasOperator) {
    return {
      token: {
        kind: TokenKind.OPERATOR,
        operator
      },
      end: index + operator.length
    } as const;
  }

  const character = text.charAt(index);
  const isBracket = character === "(" || character === ")";
  const kind = isBracket ? BRACKETS.get(character) : undefined;
  return kind === undefined ? null : {
    token: {
       kind 
    },
    end: index + 1
  } as const;
}

function tokenAt(place: Place) {
  const found = numberAt(place) ?? symbolAt(place);
  const isFound = found !== null;
  if (isFound) {
    return found;
  }

  const word = wordAt(place);
  return word.end === place.index ? null : word;
}

/** The parts of a math expression, or null for text that is none. */
export function mathTokens(text: string) {
  const tokens: Token[] = [];
  let index = readAt({
    pattern: SPACE,
    text,
    index: 0
  }).length;
  while (index < text.length) {
    const found = tokenAt({
      text,
      index
    });
    const isUnreadable = found === null || found.end > text.length;
    if (isUnreadable) {
      return null;
    }

    tokens.push(found.token);
    index = found.end + readAt({
      pattern: SPACE,
      text,
      index: found.end
    }).length;
  }

  return tokens;
}
