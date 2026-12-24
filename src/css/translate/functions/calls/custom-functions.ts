import { replaceCalls } from "#src/css/parse/syntax/calls.js";
import { foldMath } from "#src/css/parse/math/expression/fold.js";
import { parseVariable } from "#src/css/parse/math/values.js";
import type { AtRuleBlock, Block, RuleBlock } from "#src/css/parse/syntax/parser.js";
import { BlockKind, parseCss } from "#src/css/parse/syntax/parser.js";
import { matchingParenthesis, splitCommas } from "#src/css/parse/syntax/split.js";
import { argumentsOf, UnreadableValue } from "#src/css/translate/functions/unreadable-value.js";
import { matchesSyntax } from "./value-syntax.ts";

// `@function --twice(--a <length>: 1px) { result: calc(var(--a) * 2) }`, called
// as `--twice(3px)`: the call is replaced by the result, its parameters and
// local custom properties written in. What the result reads of the element's own
// custom properties stays a `var()`.

/** The name of the at-rule. */
export const FUNCTION_AT_RULE = "function";

const RESULT = "result";
const FUNCTION_CALL = /(?<![\w-])--[\w-]+\(/gu;
const VARIABLE_CALL = /(?<![\w-])var\(/giu;
const PARAMETER = /^(?<name>--[\w-]+)\s*(?<syntax>[^:]*?)\s*(?::(?<fallback>.*))?$/su;
const RETURNS = /^returns\s+(?<syntax>.+)$/isu;
const BRACED = /^\{(?<text>.*)\}$/su;
const CONDITIONS: ReadonlyMap<string, string> = new Map([
  ["media", "media"],
  ["supports", "supports"]
]);

interface Parameter {
  name: string;
  syntax: string;
  fallback: string | null;
}

/** A custom function a stylesheet declares. */
export interface CustomFunction {
  name: string;
  parameters: readonly Parameter[];
  returns: string;
  /** What `result` and each local custom property is, an `if()` where at-rules decide. */
  values: ReadonlyMap<string, string>;
}

interface Assignment {
  property: string;
  value: string;
  conditions: readonly string[];
  line: number;
  column: number;
}

function parameterOf(text: string) {
  const groups = PARAMETER.exec(text)?.groups;
  const name = groups?.["name"];
  const isNameMissing = name === undefined;
  if (isNameMissing) {
    throw new UnreadableValue(`"${text}" is not a parameter of a @function: write --name, with a type and a default if it has them (--size <length>: 1px)`);
  }

  return {
    name,
    syntax: groups?.["syntax"] ?? "",
    fallback: groups?.["fallback"]?.trim() ?? null
  } satisfies Parameter;
}

// The assignments of a body in source order, each with the conditions of the at-rules around it.
function assignmentsOf({ rule, conditions }: {
  rule: RuleBlock;
  conditions: readonly string[];
}) {
  const own: Assignment[] = rule.declarations.map(({ property, value, at }) => ({
    property,
    value,
    conditions,
    ...at
  }));
  // What is written after a nested at-rule is a rule of its own to CSS Nesting
  const found: Assignment[] = [...own, ...rule.nested.flatMap(nested => assignmentsOf({
    rule: nested,
    conditions
  }))];
  for (const block of rule.nestedAtRules) {
    const test = CONDITIONS.get(block.name);
    const isTest = test !== undefined;
    if (!isTest) {
      throw new UnreadableValue(`@${block.name} inside a @function has no WinUI meaning (@media and @supports choose a result)`);
    }

    const inner = (block.children ?? []).filter(child => child.kind === BlockKind.RULE);
    found.push(
      ...inner.flatMap(child => assignmentsOf({
        rule: child,
        conditions: [...conditions, `${test}(${block.prelude})`]
      }))
    );
  }

  return found.toSorted((first, second) => first.line - second.line || first.column - second.column);
}

// The last assignment that applies wins, so each one with conditions chooses between itself and the ones before it.
function valuesOf(assignments: readonly Assignment[]) {
  const values = new Map<string, string>();
  for (const { property, value, conditions } of assignments) {
    const earlier = values.get(property);
    const otherwise = earlier === undefined ? "" : `; else: ${earlier}`;
    const isConditional = conditions.length > 0;
    values.set(property, isConditional ? `if(${conditions.join(" and ")}: ${value}${otherwise})` : value);
  }

  return values;
}

/** Reads one `@function`; throws UnreadableValue for one that is not written as CSS has it. */
export function customFunction({ block, css }: {
  block: AtRuleBlock;
  /** The text the block's offsets are in. */
  css: string;
}) {
  const { prelude } = block;
  const open = prelude.indexOf("(");
  const name = prelude.slice(0, open).trim();
  const close = matchingParenthesis({
    text: prelude,
    open
  });
  const isNamed = open > 0 && name.startsWith("--") && close < prelude.length;
  const text = css.slice(css.indexOf("{", block.start), block.end);
  const isReadable = isNamed && block.children !== null;
  if (!isReadable) {
    throw new UnreadableValue("@function takes a name with parentheses and a body: @function --twice(--a) { result: calc(var(--a) * 2) }");
  }

  const [body] = parseCss(`&${text}`);
  const values = valuesOf(
                   body?.kind === BlockKind.RULE ? assignmentsOf({
    rule: body,
    conditions: []
  }) : []
                 );
  if (!values.has(RESULT)) {
    throw new UnreadableValue(`@function ${name}() has no result: write result: and the value it gives`);
  }

  const parameters = prelude.slice(open + 1, close).trim();
  return {
    name,
    parameters: parameters === "" ? [] : splitCommas(parameters).map(parameterOf),
    returns: RETURNS.exec(prelude.slice(close + 1).trim())?.groups?.["syntax"] ?? "",
    values
  } satisfies CustomFunction;
}

/** Every `@function` of a stylesheet, in any at-rule but another `@function`. */
export function functionBlocks(blocks: readonly Block[]) {
  const found: AtRuleBlock[] = blocks.flatMap(block => {
    const isRule = block.kind === BlockKind.RULE;
    if (isRule) {
      return [];
    }

    return block.name === FUNCTION_AT_RULE ? [block] : functionBlocks(block.children ?? []);
  });
  return found;
}

interface Scope {
  called: CustomFunction;
  /** The arguments, final text that is not read again. */
  given: ReadonlyMap<string, string>;
  /** The names being worked out, to find a loop. */
  open: readonly string[];
}

// A value of a function's body with its parameters and locals written in; any other custom property is the element's.
function written({ value, scope }: {
  value: string;
  scope: Scope;
}) {
  const { called, given, open } = scope;
  const result: string = replaceCalls({
    value,
    pattern: VARIABLE_CALL,
    replace(call) {
      const reference = parseVariable(call);
      const name = reference?.name ?? "";
      const argument = given.get(name);
      const local = called.values.get(name);
      const isLoop = open.includes(name);
      if (isLoop) {
        throw new UnreadableValue(`${name} in @function ${called.name}() is defined by itself`);
      }

      const isLocal = local !== undefined;
      if (isLocal) {
        return written({
          value: local,
          scope: {
            ...scope,
            open: [...open, name]
          }
        });
      }

      const fallback = reference?.fallback ?? null;
      const otherwise = fallback === null ? null : `var(${name}, ${written({
        value: fallback,
        scope
      })})`;
      return argument ?? otherwise;
    }
  });
  return result;
}

function checked({ value, syntax, what }: {
  value: string;
  syntax: string;
  what: string;
}) {
  const folded = foldMath(value);
  const isTaken = matchesSyntax({
    value: folded,
    syntax
  });
  if (!isTaken) {
    throw new UnreadableValue(`${what} is a ${syntax}, found "${value}"`);
  }

  return folded;
}

function isOpenGroup(text: string) {
  return text.split("{").length > text.split("}").length;
}

// The arguments of a call; one in braces keeps its commas.
function argumentTexts(text: string) {
  const texts: string[] = [];
  for (const piece of text === "" ? [] : splitCommas(text)) {
    const last = texts.at(-1);
    const isInGroup = last !== undefined && isOpenGroup(last);
    if (isInGroup) {
      texts.splice(-1, 1, `${last}, ${piece}`);
    } else {
      texts.push(piece);
    }
  }

  return texts.map(each => BRACED.exec(each)?.groups?.["text"]?.trim() ?? each);
}

function argumentValues({ called, call }: {
  called: CustomFunction;
  call: string;
}) {
  const texts = argumentTexts(argumentsOf(call));
  const hasTooMany = texts.length > called.parameters.length;
  if (hasTooMany) {
    throw new UnreadableValue(`${called.name}() takes ${called.parameters.length} arguments, found ${texts.length}`);
  }

  const given = new Map<string, string>();
  for (const [index, { name, syntax, fallback }] of called.parameters.entries()) {
    const argument = texts[index] ?? "";
    const value = argument === "" ? fallback : argument;
    const isMissing = value === null;
    if (isMissing) {
      throw new UnreadableValue(`${called.name}() needs a value for ${name}, which has no default`);
    }

    const isDefault = argument === "";
    given.set(
      name, checked({
      value: isDefault ? written({
        value,
        scope: {
          called,
          given,
          open: [RESULT]
        }
      }) : value,
      syntax,
      what: `${name} of ${called.name}()`
    })
    );
  }

  return given;
}

/** A value with every call of a custom function replaced by its result. */
export function expandCustomFunctions({ value, functions, open = [] }: {
  value: string;
  functions: ReadonlyMap<string, CustomFunction>;
  /** The functions being worked out, to find one that calls itself. */
  open?: readonly string[];
}) {
  const expanded: string = replaceCalls({
    value,
    pattern: FUNCTION_CALL,
    replace(call) {
      const name = call.slice(0, call.indexOf("("));
      const called = functions.get(name);
      const isUndeclared = called === undefined;
      if (isUndeclared) {
        throw new UnreadableValue(`${name}() is not a @function this stylesheet declares`);
      }

      const isLoop = open.includes(name);
      if (isLoop) {
        throw new UnreadableValue(`@function ${name}() calls itself`);
      }

      const given = argumentValues({
        called,
        call: expandArguments({
          call,
          functions,
          open
        })
      });
      const result = expandCustomFunctions({
        value: written({
          value: called.values.get(RESULT) ?? "",
          scope: {
            called,
            given,
            open: [RESULT]
          }
        }),
        functions,
        open: [...open, name]
      });
      return checked({
        value: result,
        syntax: called.returns,
        what: `the result of ${name}()`
      });
    }
  });
  return expanded;
}

// The calls among the arguments are worked out first: they are the caller's.
function expandArguments({ call, functions, open }: {
  call: string;
  functions: ReadonlyMap<string, CustomFunction>;
  open: readonly string[];
}) {
  const start = call.indexOf("(") + 1;
  const inner: string = expandCustomFunctions({
    value: call.slice(start, -1),
    functions,
    open
  });
  return `${call.slice(0, start)}${inner})`;
}
