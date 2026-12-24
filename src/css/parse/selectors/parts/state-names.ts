import type { PseudoClass } from "./compound.ts";
import { ControlState, LANGUAGE_STATE } from "./control-state.ts";
import { readString, splitSelectors } from "./selector-text.ts";
import { PseudoState } from "#src/css/translate/types.js";

const DIRECTION = "dir";
const LANGUAGE = "lang";
const LANGUAGE_RANGE = /^(?:\*|[a-z]+)(?:-(?:\*|[a-z0-9]+))*$/iu;
const DIRECTIONS: ReadonlyMap<string, PseudoState> = new Map([
  ["ltr", ControlState.LEFT_TO_RIGHT],
  ["rtl", ControlState.RIGHT_TO_LEFT]
]);
const STATES: ReadonlyMap<string, PseudoState> = new Map(
  [...Object.values(PseudoState), ...Object.values(ControlState)].map(state => [state, state])
);

/** The pseudo-classes a control reports as it enters and leaves a state. */
export const STATE_NAMES: ReadonlySet<string> = new Set([
  ...[...STATES.keys()].filter(name => !name.startsWith(`${DIRECTION}-`)),
  DIRECTION,
  LANGUAGE
]);

function languageOf(range: string) {
  const isQuoted = range.startsWith("\"") || range.startsWith("'");
  return isQuoted ? readString({
    text: range,
    start: 0
  }).value : range.replaceAll("\\", "");
}

function languageStates(argument: string) {
  const languages = splitSelectors(argument).map(languageOf);
  const isReadable = languages.every(language => LANGUAGE_RANGE.test(language));
  return isReadable ? {
    isValid: true,
    states: languages.map(language => `${LANGUAGE_STATE}${language.toLowerCase()}` as const)
  } as const : {
    isValid: false,
    reason: `:lang(${argument}) takes language ranges (en, "*-US")`
  } as const;
}

/**
 * The states a pseudo-class asks for, any of which satisfies it: `:lang(en, fr)`
 * is two. Only for a name in `STATE_NAMES`; a reason for an argument it cannot take.
 */
export function statesOf({ name, argument }: PseudoClass) {
  const isLanguage = name === LANGUAGE;
  if (isLanguage) {
    return languageStates(argument ?? "");
  }

  const isDirection = name === DIRECTION;
  const state = isDirection ? DIRECTIONS.get((argument ?? "").toLowerCase()) : STATES.get(name);
  const isUnknown = state === undefined;
  if (isUnknown) {
    return {
      isValid: false,
      reason: isDirection ? `:dir(${argument ?? ""}) takes ltr or rtl` : `:${name} is no state`
    } as const;
  }

  return {
    isValid: true,
    states: [state]
  } as const;
}

/** The pseudo-class a state is written as: `dir-rtl` is `:dir(rtl)`. */
export function pseudoClassOf(state: PseudoState) {
  const functional = [DIRECTION, LANGUAGE].find(name => state.startsWith(`${name}-`));
  return functional === undefined ? `:${state}` : `:${functional}(${state.slice(functional.length + 1).replaceAll("*", "\\*")})`;
}
