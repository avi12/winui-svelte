import { combineHeld, ConditionKind, foldCondition, parseCondition } from "#src/css/conditions/condition-tree.js";
import type { ConditionTerm } from "#src/css/conditions/condition-tree.js";
import { replaceCalls } from "#src/css/parse/syntax/calls.js";
import { matchingParenthesis } from "#src/css/parse/syntax/split.js";
import { argumentsOf, NOTHING, UnreadableValue } from "#src/css/translate/functions/unreadable-value.js";

// `if(media(width > 600px): 2px; else: 1px)`: the value of the first branch
// whose condition holds. A condition nobody can answer yet stays, with the
// branches after it.

const IF_CALL = /(?<![\w-])if\(/giu;
const ELSE = "else";
const BRANCH_END = ";";
const CONDITION_END = ":";

/** The tests an `if()` asks. */
export const TestName = {
  MEDIA: "media",
  STYLE: "style",
  SUPPORTS: "supports"
} as const;

const TEST_NAMES: ReadonlySet<string> = new Set(Object.values(TestName));

/** Answers one test of an `if()`; null while it is not known. */
type Decide = (test: ConditionTerm) => boolean | null;

interface Branch {
  condition: string;
  value: string;
}

// The index of a separator outside parentheses, or the text's length.
function separatorAt({ text, separator, from }: {
  text: string;
  separator: string;
  from: number;
}) {
  let index = from;
  while (index < text.length && text.charAt(index) !== separator) {
    const isGroup = text.charAt(index) === "(";
    index = isGroup ? matchingParenthesis({
      text,
      open: index
    }) + 1 : index + 1;
  }

  return Math.min(index, text.length);
}

function branchesOf(call: string) {
  const text = argumentsOf(call);
  const branches: Branch[] = [];
  let start = 0;
  while (start < text.length) {
    const end = separatorAt({
      text,
      separator: BRANCH_END,
      from: start
    });
    const branch = text.slice(start, end);
    const colon = separatorAt({
      text: branch,
      separator: CONDITION_END,
      from: 0
    });
    const condition = branch.slice(0, colon).trim();
    const isReadable = condition !== "" && colon < branch.length;
    if (!isReadable) {
      throw new UnreadableValue(`${call} is not an if(): write if(media(width > 600px): 2px; else: 1px)`);
    }

    branches.push({
      condition,
      value: branch.slice(colon + 1).trim()
    });
    start = end + 1;
  }

  return branches;
}

function holds({ condition, decide, pending }: {
  condition: string;
  decide: Decide;
  pending: ConditionTerm[];
}) {
  const isElse = condition.toLowerCase() === ELSE;
  if (isElse) {
    return true;
  }

  const node = parseCondition(condition);
  const isUnreadable = node === null;
  if (isUnreadable) {
    throw new UnreadableValue(`"${condition}" is not a condition of an if(): write media(), supports() or style(), joined by and, or and not`);
  }

  const undecided: ConditionTerm[] = [];
  const isHeld = foldCondition<boolean | null>({
    node,
    fold({ node: current, children }) {
      const isTerm = current.kind === ConditionKind.TERM;
      if (!isTerm) {
        return combineHeld({
          kind: current.kind,
          held: children
        });
      }

      if (!TEST_NAMES.has(current.name)) {
        throw new UnreadableValue(`${current.name || "(...)"} is not a test of an if(): it asks media(), supports() and style()`);
      }

      const answer = decide(current);
      undecided.push(...answer === null ? [current] : []);
      return answer;
    }
  });
  pending.push(...isHeld === null ? undecided : []);
  return isHeld;
}

/**
 * A value with every `if()` that `decide` settles replaced by its branch, and
 * the tests still open: an `if()` with one keeps its branches from there on.
 */
export function resolveConditions({ value, decide }: {
  value: string;
  decide: Decide;
}) {
  const pending: ConditionTerm[] = [];
  function resolve(text: string) {
    const replaced: string = replaceCalls({
    value: text,
    pattern: IF_CALL,
    replace(call) {
      const left: string[] = [];
      for (const { condition, value: branchValue } of branchesOf(call)) {
        const isHeld = holds({
          condition,
          decide,
          pending
        });
        const isChosen = isHeld === true && left.length === 0;
        if (isChosen) {
          return branchValue === "" ? NOTHING : resolve(branchValue);
        }

        left.push(...isHeld === false ? [] : [`${isHeld === true ? ELSE : condition}: ${branchValue}`]);
      }

      return left.length === 0 ? NOTHING : `if(${left.join("; ")})`;
    }
  });
    return replaced;
  }

  return {
    value: resolve(value),
    pending
  };
}
