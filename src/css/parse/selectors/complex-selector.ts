import { AttributeOperator, Combinator, emptyCompound } from "./parts/compound.ts";
import type { AttributeTest, Compound } from "./parts/compound.ts";
import { closingBracket, isSpace, readName, readString, splitSelectors } from "./parts/selector-text.ts";
import { STATE_NAMES } from "./parts/state-names.ts";

export { Combinator } from "./parts/compound.ts";
export type { AttributeTest, Compound, PseudoClass } from "./parts/compound.ts";

/** The pseudo-classes that report a control's state, which a generated class cannot stand for. */
export const STATE_PSEUDO_CLASSES = STATE_NAMES;

const EXPLICIT_COMBINATORS: ReadonlyMap<string, Combinator> = new Map([
  [">", Combinator.CHILD],
  ["+", Combinator.NEXT_SIBLING],
  ["~", Combinator.LATER_SIBLING]
]);
// CSS 2 wrote these pseudo-elements with one colon, and browsers still read them.
const LEGACY_ELEMENTS: ReadonlySet<string> = new Set(["before", "after", "first-line", "first-letter"]);
const NAMESPACE_MARK = "|";
const UNIVERSAL = "*";
const ATTRIBUTE_OPERATOR = /^\s*([~|^$*]?=)\s*/u;
const ATTRIBUTE_FLAG = /^\s*(?<flag>[is])?\s*$/iu;

interface Reading {
  text: string;
  index: number;
  compound: Compound;
}

function failure(reason: string) {
  return {
    isValid: false,
    reason
  } as const;
}

function unreadable(text: string) {
  return failure(`"${text}" cannot be read as a selector`);
}

type Step = {
  readonly end: number;
} | {
  readonly isValid: false;
  readonly reason: string;
};

function to(end: number) {
  return { end } as const;
}

function readPseudo({ text, index, compound }: Reading) {
  const isElement = text.charAt(index + 1) === ":";
  const { name, end } = readName({
    text,
    start: index + (isElement ? 2 : 1)
  });
  const isUnnamed = name === "";
  if (isUnnamed) {
    return unreadable(text.slice(index));
  }

  const hasArgument = text.charAt(end) === "(";
  const close = hasArgument ? closingBracket({
    text,
    open: end
  }) : end;
  const pseudo = {
    name: name.toLowerCase(),
    argument: hasArgument ? text.slice(end + 1, close).trim() : null
  };
  const isPseudoElement = isElement || LEGACY_ELEMENTS.has(pseudo.name);
  if (isPseudoElement) {
    compound.pseudoElement = pseudo;
  } else {
    compound.pseudoClasses.push(pseudo);
  }

  return to(hasArgument ? close + 1 : end);
}

// The value of `[name="value" i]`, from the text after the operator.
function attributeValue(text: string) {
  const isString = text.startsWith("\"") || text.startsWith("'");
  const { value, end } = isString ? readString({
    text,
    start: 0
  }) : {
    value: readName({
      text,
      start: 0
    }).name,
    end: readName({
      text,
      start: 0
    }).end
  };
  const flag = ATTRIBUTE_FLAG.exec(text.slice(end));
  const isUnreadable = flag === null || end === 0;
  return isUnreadable ? null : {
    value,
    isCaseInsensitive: flag.groups?.["flag"]?.toLowerCase() === "i"
  };
}

/** Reads what is between the brackets of an attribute selector; null when it is not one. */
function attributeTest(content: string) {
  const text = content.trim().replace(/^\*?\|(?!=)/u, "");
  const { name, end } = readName({
    text,
    start: 0
  });
  const rest = text.slice(end);
  const written = ATTRIBUTE_OPERATOR.exec(rest);
  const operator = Object.values(AttributeOperator).find(each => each === (written?.[1] ?? ""));
  const isUnreadable = name === "" || operator === undefined || (written === null && rest.trim() !== "");
  if (isUnreadable) {
    return null;
  }

  const isPresence = written === null;
  if (isPresence) {
    return {
      name,
      operator,
      value: "",
      isCaseInsensitive: false
    } satisfies AttributeTest;
  }

  const value = attributeValue(rest.slice(written[0].length));
  return value === null ? null : {
    name,
    operator,
    ...value
  } satisfies AttributeTest;
}

function readAttribute({ text, index, compound }: Reading) {
  const close = closingBracket({
    text,
    open: index
  });
  const test = attributeTest(text.slice(index + 1, close));
  const isUnreadable = test === null || close === text.length;
  if (isUnreadable) {
    return unreadable(text.slice(index));
  }

  compound.attributes.push(test);
  return to(close + 1);
}

// A name after its mark (`.name`, `#name`), kept with the others of its kind.
function readMarked(names: "classes" | "ids") {
  return ({ text, index, compound }: Reading) => {
    const { name, end } = readName({
      text,
      start: index + 1
    });
    const isUnnamed = name === "";
    if (isUnnamed) {
      return unreadable(text.slice(index));
    }

    compound[names].push(name);
    return to(end);
  };
}

const readClass = readMarked("classes");
const readId = readMarked("ids");

// A type or `*` at `start`: its name, null for `*`, and where it ends.
function readTypeName({ text, start }: {
  text: string;
  start: number;
}) {
  const isUniversal = text.charAt(start) === UNIVERSAL;
  const { name, end } = readName({
    text,
    start
  });
  return {
    name: isUniversal ? null : name,
    end: isUniversal ? start + 1 : end
  };
}

// `border`, `*`, and either behind a namespace: `*|border` is any namespace, `|border` none.
function readType({ text, index, compound }: Reading) {
  const first = readTypeName({
    text,
    start: index
  });
  const isNamespace = text.charAt(first.end) === NAMESPACE_MARK;
  const isNamed = isNamespace && first.name !== null && first.name !== "";
  if (isNamed) {
    return failure(`the namespace "${first.name ?? ""}" has no WinUI meaning: every element is WinUI's own, so write the type alone`);
  }

  const { name, end } = isNamespace ? readTypeName({
    text,
    start: first.end + 1
  }) : first;
  const isUnnamed = name === "";
  if (isUnnamed) {
    return unreadable(text.slice(index));
  }

  compound.elementType = name?.toLowerCase() ?? null;
  return to(end);
}

const PIECES: ReadonlyMap<string, (reading: Reading) => Step> = new Map([
  [".", readClass],
  ["#", readId],
  ["[", readAttribute],
  [":", readPseudo]
]);

// Reads one compound from `start`; `end` is where it stops (a space, a combinator or the end).
function readCompound({ text, start }: {
  text: string;
  start: number;
}) {
  const compound = emptyCompound();
  let index = start;
  while (index < text.length) {
    const character = text.charAt(index);
    const isEnd = isSpace(character) || EXPLICIT_COMBINATORS.has(character);
    if (isEnd) {
      break;
    }

    const read = PIECES.get(character);
    const isMisplaced = read === undefined && index !== start;
    if (isMisplaced) {
      return unreadable(text.slice(index));
    }

    const step: Step = (read ?? readType)({
      text,
      index,
      compound
    });
    const isUnreadable = "reason" in step;
    if (isUnreadable) {
      return step;
    }

    index = step.end;
  }

  return {
    isValid: true,
    compound,
    end: index
  } as const;
}

function skipSpace({ text, start }: {
  text: string;
  start: number;
}) {
  let end = start;
  while (end < text.length && isSpace(text.charAt(end))) {
    end++;
  }

  return end;
}

/**
 * A complex selector (`.list > .item:first-child`) as its compounds and the
 * combinators between them, or why it cannot be read. A relative one (`> .item`,
 * what `:has()` takes) keeps the combinator it starts with on its first compound.
 */
export function parseComplexSelector(text: string) {
  const compounds: Compound[] = [];
  const source = text.trim();
  let index = 0;
  let combinator: Combinator | null = null;
  while (index < source.length) {
    const spaceEnd = skipSpace({
      text: source,
      start: index
    });
    const hasSpace = spaceEnd > index;
    index = spaceEnd;
    const explicit = EXPLICIT_COMBINATORS.get(source.charAt(index));
    const isExplicit = explicit !== undefined;
    if (isExplicit) {
      const isDoubled = combinator !== null;
      if (isDoubled) {
        return unreadable(source);
      }

      combinator = explicit;
      index++;
      continue;
    }

    const read = readCompound({
      text: source,
      start: index
    });
    if (!read.isValid) {
      return read;
    }

    const implicit = hasSpace ? Combinator.DESCENDANT : null;
    read.compound.combinator = combinator ?? (compounds.length === 0 ? null : implicit);
    compounds.push(read.compound);
    combinator = null;
    index = read.end;
  }

  const isUnfinished = compounds.length === 0 || combinator !== null;
  return isUnfinished ? unreadable(source) : {
    isValid: true,
    compounds
  } as const;
}

/** A selector list's selectors, split at its top-level commas. */
export function splitSelectorList(text: string) {
  return splitSelectors(text).filter(selector => selector !== "");
}
