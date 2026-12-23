import type { Sample } from "./sample.ts";
import { CssSyntaxError } from "#src/css/parse/syntax/parser.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { NO_WRITTEN_REASON } from "#src/css/translate/unsupported/reasons.js";
import { SEVERITY_ERROR } from "#src/css/translate/types.js";
import { ValidationCode } from "#src/css/validate/diagnostic.js";
import { validateComponent } from "#src/css/validate/validate.js";

// Tries a sample the way a component's <style> is: through the validator that
// the build, the editors and stylelint share. A property only some elements
// have is tried on each of these, and one that takes it is enough.

const ELEMENTS = [
  "border",
  "stack-panel",
  "text-block",
  "grid",
  "button",
  "text-box",
  "rectangle",
  "path",
  "image",
  "scroll-viewer",
  "rich-text-block",
  "canvas"
];
const FILENAME = "Sample.svelte";
// What a message says when nobody has written why: no answer to an author.
const UNWRITTEN = [
  NO_WRITTEN_REASON,
  "a control reports :hover",
  "has no WinUI meaning in a selector",
  "@media features restyle as the environment changes"
];

/** How a sample fared: taken, refused with a reason, or refused without one. */
export const Verdict = {
  SUPPORTED: "supported",
  UNSUPPORTED: "unsupported",
  UNEXPLAINED: "unexplained"
} as const;

/** One of the verdicts in `Verdict`. */
export type Verdict = (typeof Verdict)[keyof typeof Verdict];

/** A verdict, with the error's message for a sample that was refused. */
export interface Outcome {
  readonly verdict: Verdict;
  readonly message: string;
}

const catalogue = loadWinuiCatalogue();

function markupFor(element: string) {
  return `<stack-panel class="list"><${element} class="x"></${element}><border class="y"></border><text-block class="t" text="a"></text-block></stack-panel>`;
}

// The first error; what the CSS parser cannot read at all is one too.
function problemOf(source: string) {
  try {
    return validateComponent({
      source,
      filename: FILENAME,
      resources: catalogue
    }).find(({ severity }) => severity === SEVERITY_ERROR);
  } catch (error) {
    if (!(error instanceof CssSyntaxError)) {
      throw error;
    }

    return {
      code: ValidationCode.INVALID_CSS,
      message: error.message
    };
  }
}

function outcomeOn({ markup, css }: {
  markup: string;
  css: string;
}) {
  const problem = problemOf(`${markup}\n<style>\n${css}\n</style>\n`);
  const isTaken = problem === undefined;
  if (isTaken) {
    return {
      verdict: Verdict.SUPPORTED,
      message: ""
    } satisfies Outcome;
  }

  const isUnwritten = problem.code === ValidationCode.INVALID_CSS || UNWRITTEN.some(text => problem.message.includes(text));
  return {
    verdict: isUnwritten ? Verdict.UNEXPLAINED : Verdict.UNSUPPORTED,
    message: problem.message,
    isAboutElement: problem.message.includes(" on <")
  };
}

/** Tries a sample; the first element that takes it settles it. */
export function tryOut({ css, markup }: Sample) {
  const markups = markup === undefined ? ELEMENTS.map(markupFor) : [markup];
  let refusal: Outcome | null = null;
  for (const each of markups) {
    const outcome = outcomeOn({
      markup: each,
      css
    });
    const isTaken = outcome.verdict === Verdict.SUPPORTED;
    // The same words on the first two elements are about the CSS, not about the element
    const isAboutCss = refusal?.message === outcome.message;
    if (isTaken || isAboutCss) {
      return outcome;
    }

    refusal = refusal === null || outcome.isAboutElement !== true ? outcome : refusal;
  }

  return refusal ?? {
    verdict: Verdict.UNEXPLAINED,
    message: "no element to try it on"
  } satisfies Outcome;
}
