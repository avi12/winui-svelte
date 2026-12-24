/** How a compound relates to the one before it. */
export const Combinator = {
  DESCENDANT: " ",
  CHILD: ">",
  NEXT_SIBLING: "+",
  LATER_SIBLING: "~"
} as const;

/** One of the combinators in `Combinator`. */
export type Combinator = (typeof Combinator)[keyof typeof Combinator];

/** A pseudo-class or pseudo-element of a compound, with the text in its parentheses when it has any. */
export interface PseudoClass {
  name: string;
  argument: string | null;
}

/** How an attribute selector compares: `[a]`, `[a=b]`, `[a~=b]`, `[a|=b]`, `[a^=b]`, `[a$=b]`, `[a*=b]`. */
export const AttributeOperator = {
  PRESENT: "",
  EQUALS: "=",
  WORD: "~=",
  DASH: "|=",
  STARTS: "^=",
  ENDS: "$=",
  CONTAINS: "*="
} as const;

/** One of the operators in `AttributeOperator`. */
export type AttributeOperator = (typeof AttributeOperator)[keyof typeof AttributeOperator];

/** One `[name=value i]` of a compound. */
export interface AttributeTest {
  name: string;
  operator: AttributeOperator;
  value: string;
  isCaseInsensitive: boolean;
}

/** A type, classes and pseudo-classes that one element must all satisfy. */
export interface Compound {
  /** How this compound relates to the previous one; null for the first. */
  combinator: Combinator | null;
  elementType: string | null;
  classes: string[];
  ids: string[];
  attributes: AttributeTest[];
  pseudoClasses: PseudoClass[];
  /** The part of the element the compound styles (`::placeholder`); null for the element itself. */
  pseudoElement: PseudoClass | null;
}

/** A compound that says nothing yet, which every element satisfies. */
export function emptyCompound() {
  const compound: Compound = {
    combinator: null,
    elementType: null,
    classes: [],
    ids: [],
    attributes: [],
    pseudoClasses: [],
    pseudoElement: null
  };
  return compound;
}
