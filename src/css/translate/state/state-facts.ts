import { ControlState, LANGUAGE_STATE } from "#src/css/parse/selectors/parts/control-state.js";
import type { PseudoState } from "#src/css/translate/types.js";

/** What says that a control entered or left a state: the names of its properties and of its events, any it has. */
export interface StateFacts {
  readonly properties: readonly string[];
  readonly events: readonly string[];
}

const ENABLED_EVENTS = ["IsEnabledChanged"];
const WRITABLE: StateFacts = {
  properties: ["isReadOnly", "isEditable"],
  events: ENABLED_EVENTS
};
const DIRECTION: StateFacts = {
  properties: ["flowDirection"],
  events: []
};
const LANGUAGE: StateFacts = {
  properties: ["language"],
  events: []
};
const FACTS: ReadonlyMap<string, StateFacts> = new Map<string, StateFacts>([
  [ControlState.ENABLED, {
    properties: [],
    events: ENABLED_EVENTS
  }],
  [ControlState.READ_WRITE, WRITABLE],
  [ControlState.READ_ONLY, WRITABLE],
  [ControlState.PLACEHOLDER_SHOWN, {
    properties: ["placeholderText"],
    events: ["TextChanged", "PasswordChanged", "ValueChanged", "SelectionChanged", "DateChanged"]
  }],
  [ControlState.INDETERMINATE, {
    properties: ["isIndeterminate"],
    events: ["Checked", "Unchecked", "Indeterminate"]
  }],
  [ControlState.OPEN, {
    properties: ["isExpanded", "isDropDownOpen", "isCalendarOpen", "isPaneOpen", "isSuggestionListOpen", "isOpen"],
    events: []
  }],
  [ControlState.POPOVER_OPEN, {
    properties: ["isOpen"],
    events: []
  }],
  [ControlState.FULLSCREEN, {
    properties: ["isFullWindow"],
    events: []
  }],
  [ControlState.LEFT_TO_RIGHT, DIRECTION],
  [ControlState.RIGHT_TO_LEFT, DIRECTION]
]);
const NOTHING: StateFacts = {
  properties: [],
  events: []
};

/** What says that a control entered or left a state its properties and events tell. */
export function stateFactsOf(state: PseudoState) {
  return state.startsWith(LANGUAGE_STATE) ? LANGUAGE : FACTS.get(state) ?? NOTHING;
}
