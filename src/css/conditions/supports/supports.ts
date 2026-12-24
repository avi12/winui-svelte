import { combineHeld, ConditionKind, foldCondition, parseCondition } from "#src/css/conditions/condition-tree.js";
import type { ConditionTerm } from "#src/css/conditions/condition-tree.js";
import { FONT_FORMATS, FONT_TECHNOLOGIES } from "#src/css/translate/text/font-face.js";

/** The problems a build finds in a stylesheet, as messages: none when it takes it. */
export type ProblemsOf = (css: string) => readonly string[];

/** What a build says of an at-rule it knows nothing to do with, up to the reason. */
export function atRuleRefusal(name: string) {
  return `@${name} has no WinUI meaning`;
}

const DECLARATION = /^(?<property>-{0,2}[a-z_][\w-]*)\s*:/iu;
const CUSTOM_PROPERTY = "--";
const AT_RULE = /^@(?<name>[a-z][\w-]*)$/iu;

type Answer = (input: {
  text: string;
  problemsOf: ProblemsOf;
}) => boolean | null;

// `(display: grid)`: a custom property is always taken, as in CSS.
function takesDeclaration({ text, problemsOf }: Parameters<Answer>[0]) {
  const property = DECLARATION.exec(text)?.groups?.["property"];
  const isDeclaration = property !== undefined;
  if (!isDeclaration) {
    return null;
  }

  return property.startsWith(CUSTOM_PROPERTY) || problemsOf(`.x { ${text} }`).length === 0;
}

function takesAtRule({ text, problemsOf }: Parameters<Answer>[0]) {
  const name = AT_RULE.exec(text)?.groups?.["name"]?.toLowerCase();
  const isAtRule = name !== undefined;
  return isAtRule ? !problemsOf(`@${name} --a { }`).some(problem => problem.startsWith(atRuleRefusal(name))) : null;
}

// What each function asks; one that is not here is unknown, which `not` leaves unknown.
const ANSWERS: ReadonlyMap<string, Answer> = new Map<string, Answer>([
  ["", takesDeclaration],
  ["selector", ({ text, problemsOf }) => problemsOf(`${text} { opacity: 0.5 }`).length === 0],
  ["at-rule", takesAtRule],
  ["font-format", ({ text }) => FONT_FORMATS.has(text.toLowerCase())],
  ["font-tech", ({ text }) => FONT_TECHNOLOGIES.has(text.toLowerCase())]
]);

function answerOf({ term, problemsOf }: {
  term: ConditionTerm;
  problemsOf: ProblemsOf;
}) {
  return ANSWERS.get(term.name)?.({
    text: term.text,
    problemsOf
  }) ?? null;
}

/**
 * Whether an `@supports` condition holds: each declaration, selector and
 * at-rule in it is given to the build itself, so the answer is what the build
 * does with it. Null for text that is no condition.
 */
export function supportsHolds({ condition, problemsOf }: {
  condition: string;
  problemsOf: ProblemsOf;
}) {
  const node = parseCondition(condition);
  const isUnreadable = node === null;
  if (isUnreadable) {
    return null;
  }

  return foldCondition<boolean | null>({
    node,
    fold: ({ node: current, children }) => (current.kind === ConditionKind.TERM ? answerOf({
      term: current,
      problemsOf
    }) : combineHeld({
      kind: current.kind,
      held: children
    }))
  }) === true;
}
