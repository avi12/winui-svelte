// Reading selector text: names with their escapes, strings, brackets and the
// commas between the selectors of a list.

const ESCAPE = "\\";
const HEX_ESCAPE = /^\\([0-9a-f]{1,6})\s?/iu;
const HEX_RADIX = 16;
const NAME_CHARACTER = /[\w\-\u0080-\u{10FFFF}]/u;
const OPENING: ReadonlyMap<string, string> = new Map([["(", ")"], ["[", "]"]]);
const QUOTES: ReadonlySet<string> = new Set(["\"", "'"]);

/** Whether a character is white space between the parts of a selector. */
export function isSpace(character: string) {
  return character.trim() === "";
}

function escapeAt({ text, index }: {
  text: string;
  index: number;
}) {
  const hex = HEX_ESCAPE.exec(text.slice(index));
  const [written, code] = hex ?? [];
  const isHex = written !== undefined && code !== undefined;
  if (isHex) {
    return {
      character: String.fromCodePoint(Number.parseInt(code, HEX_RADIX)),
      end: index + written.length
    };
  }

  return {
    character: text.charAt(index + 1),
    end: index + 2
  };
}

/** The name at `start`, its escapes read, and where it ends; an empty name when there is none. */
export function readName({ text, start }: {
  text: string;
  start: number;
}) {
  let index = start;
  let name = "";
  while (index < text.length) {
    const character = text.charAt(index);
    const isEscape = character === ESCAPE;
    if (isEscape) {
      const escaped = escapeAt({
        text,
        index
      });
      name += escaped.character;
      index = escaped.end;
      continue;
    }

    if (!NAME_CHARACTER.test(character)) {
      break;
    }

    name += character;
    index++;
  }

  return {
    name,
    end: index
  };
}

/** The string whose quote is at `start`, its escapes read, and the index after its closing quote. */
export function readString({ text, start }: {
  text: string;
  start: number;
}) {
  const quote = text.charAt(start);
  let index = start + 1;
  let value = "";
  while (index < text.length && text.charAt(index) !== quote) {
    const isEscape = text.charAt(index) === ESCAPE;
    if (isEscape) {
      const escaped = escapeAt({
        text,
        index
      });
      value += escaped.character;
      index = escaped.end;
      continue;
    }

    value += text.charAt(index);
    index++;
  }

  return {
    value,
    end: index + 1
  };
}

// The index after what starts at `index`: a whole string, an escape or one character.
function afterCharacter({ text, index }: {
  text: string;
  index: number;
}) {
  const character = text.charAt(index);
  if (QUOTES.has(character)) {
    return readString({
      text,
      start: index
    }).end;
  }

  return character === ESCAPE ? index + 2 : index + 1;
}

/** The index of the bracket that closes the one at `open`; the text's length when it never closes. */
export function closingBracket({ text, open }: {
  text: string;
  open: number;
}) {
  const expected: string[] = [];
  let index = open;
  while (index < text.length) {
    const character = text.charAt(index);
    const closing = OPENING.get(character);
    const isOpening = closing !== undefined;
    if (isOpening) {
      expected.push(closing);
    }

    const isClosing = character === expected.at(-1);
    if (isClosing) {
      expected.pop();
    }

    const isBalanced = expected.length === 0;
    if (isBalanced) {
      return index;
    }

    index = afterCharacter({
      text,
      index
    });
  }

  return text.length;
}

/** A selector list's selectors, split at the commas outside brackets and strings; an empty one stays. */
export function splitSelectors(text: string) {
  const selectors: string[] = [];
  let start = 0;
  let index = 0;
  while (index < text.length) {
    const character = text.charAt(index);
    const isComma = character === ",";
    if (isComma) {
      selectors.push(text.slice(start, index).trim());
      start = index + 1;
    }

    index = OPENING.has(character) ? closingBracket({
      text,
      open: index
    }) + 1 : afterCharacter({
      text,
      index
    });
  }

  return [...selectors, text.slice(start).trim()];
}

/** A name as CSS writes it: what is no name character behind a backslash. */
export function escapeName(name: string) {
  return Array.from(name, (character, i) => {
    const isDigitFirst = i === 0 && /\d/u.test(character);
    if (isDigitFirst) {
      return `\\${character.codePointAt(0)?.toString(HEX_RADIX) ?? ""} `;
    }

    return NAME_CHARACTER.test(character) ? character : `\\${character}`;
  }).join("");
}
