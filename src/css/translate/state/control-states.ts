import { HasMarker } from "#src/css/parse/selectors/has-markers.js";
import { ControlState, LANGUAGE_STATE } from "#src/css/parse/selectors/parts/control-state.js";
import { statesOfRule } from "#src/css/translate/engine/cascade.js";
import type { Rule } from "#src/css/translate/types.js";

const CONTROL_STATES: ReadonlySet<string> = new Set(Object.values(ControlState));

/** Whether only the opt-in `states` module can tell a state. */
export function isControlState(state: string) {
  return CONTROL_STATES.has(state) || state.startsWith(LANGUAGE_STATE);
}

/** Whether a rule asks for such a state, of its own element or of another. */
export function asksControlState(rule: Rule) {
  const isOwn = statesOfRule(rule).some(isControlState);
  return isOwn || rule.classes.some(name => name.startsWith(HasMarker.ON_CONTROL_STATE));
}
