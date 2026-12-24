import type { PseudoClass } from "#src/css/parse/selectors/complex-selector.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { UnresolvableSelector } from "#src/css/relational/selectors/unresolvable.js";
import { matchOf, maybe } from "./formula.ts";
import type { Match } from "./formula.ts";

// The pseudo-classes an element's own markup answers.

const LINK_TAGS: ReadonlySet<string> = new Set(["hyperlink-button", "hyperlink"]);
const LINK_ATTRIBUTE = "navigateuri";
const HEADING_ATTRIBUTE = "automationheadinglevel";
const HEADING_LEVEL = /(\d)$/u;
const RADIX = 10;

function emptyMatch({ element }: {
  element: TemplateElement;
}) {
  const { items } = element.childLevel;
  const hasElement = element.hasText || items.some(item => item !== null);
  if (hasElement) {
    return matchOf(false);
  }

  return items.length === 0 ? matchOf(true) : maybe(`<${element.name}> holds only what depends on an {#if}, an {#each} or a snippet, so :empty cannot be told at build time: set a class from the same condition`);
}

function linkMatch({ element }: {
  element: TemplateElement;
}) {
  const isLink = element.tag !== null && LINK_TAGS.has(element.tag);
  return matchOf(isLink && element.attributes.some(({ name }) => name === LINK_ATTRIBUTE));
}

function headingLevels(argument: string) {
  return argument.split(",").map(level => Number.parseInt(level, RADIX));
}

// A heading is an element with a heading level for assistive technology, WinUI's own way to say it.
function headingMatch({ element, argument }: {
  element: TemplateElement;
  argument: string | null;
}) {
  const written = element.attributes.findLast(({ name }) => name === HEADING_ATTRIBUTE);
  const isUnwritten = written === undefined;
  if (isUnwritten) {
    return matchOf(false);
  }

  const { text } = written;
  const isUnknown = text === null;
  if (isUnknown) {
    return maybe(`<${element.name}> sets its heading level with an expression, so :heading cannot be told at build time: write the level as text, automationHeadingLevel="Level1"`);
  }

  const [, digit] = HEADING_LEVEL.exec(text) ?? [];
  const isHeading = digit !== undefined;
  const isAsked = argument === null || headingLevels(argument).includes(Number.parseInt(digit ?? "", RADIX));
  return matchOf(isHeading && isAsked);
}

const ANSWERS: ReadonlyMap<string, (input: {
  element: TemplateElement;
  argument: string | null;
}) => Match> = new Map([
  ["empty", emptyMatch],
  ["any-link", linkMatch],
  ["link", linkMatch],
  ["heading", headingMatch],
  ["defined", () => matchOf(true)]
]);

/** The pseudo-classes `markupMatch` answers. */
export const MARKUP_ANSWERS: ReadonlySet<string> = new Set(ANSWERS.keys());

/** Whether an element's own markup satisfies a pseudo-class of `MARKUP_ANSWERS`. */
export function markupMatch({ element, pseudoClass: { name, argument } }: {
  element: TemplateElement;
  pseudoClass: PseudoClass;
}) {
  const answer = ANSWERS.get(name);
  const isUnknown = answer === undefined;
  if (isUnknown) {
    throw new UnresolvableSelector(`:${name} is not answered by the markup`);
  }

  return answer({
    element,
    argument
  });
}
