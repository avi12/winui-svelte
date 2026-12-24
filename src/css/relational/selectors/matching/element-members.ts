import { DerivedMap } from "#src/runtime/derived-map.js";
import { levels } from "#src/components/generated/metadata.js";
import { ControlState } from "#src/css/parse/selectors/parts/control-state.js";
import { type StateFacts, stateFactsOf } from "#src/css/translate/state/state-facts.js";
import { PseudoState } from "#src/css/translate/types.js";

// Which WinUI elements can be in a state at all, read from the members WinUI's
// metadata says each has: a border is never checked, and a selector that asks
// it for that matches nothing, as in a browser.

const CONTROL: StateFacts = {
  properties: ["isEnabled"],
  events: []
};
// A Form is the StackPanel it lays its fields out in, the one element with this property.
const FORM_OR_FIELD: StateFacts = {
  properties: ["isEnabled", "areScrollSnapPointsRegular"],
  events: []
};
const PLAYER: StateFacts = {
  properties: ["transportControls"],
  events: []
};
const WRITABLE: StateFacts = {
  properties: ["isReadOnly", "placeholderText"],
  events: []
};
// What the metadata names for a state that the runtime reads another way.
const MEMBERS: ReadonlyMap<PseudoState, StateFacts> = new Map<PseudoState, StateFacts>([
  [PseudoState.HOVER, {
    properties: [],
    events: ["PointerEntered"]
  }],
  [PseudoState.ACTIVE, {
    properties: [],
    events: ["PointerPressed"]
  }],
  [PseudoState.FOCUS, {
    properties: [],
    events: ["GotFocus"]
  }],
  [PseudoState.FOCUS_VISIBLE, {
    properties: [],
    events: ["GotFocus"]
  }],
  [PseudoState.FOCUS_WITHIN, {
    properties: [],
    events: ["GotFocus"]
  }],
  [PseudoState.DISABLED, CONTROL],
  [ControlState.ENABLED, CONTROL],
  [PseudoState.CHECKED, {
    properties: [],
    events: ["Checked", "Toggled"]
  }],
  [ControlState.INDETERMINATE, {
    properties: ["isIndeterminate"],
    events: ["Indeterminate"]
  }],
  [ControlState.PLACEHOLDER_SHOWN, {
    properties: ["placeholderText"],
    events: []
  }],
  [ControlState.READ_WRITE, WRITABLE],
  [ControlState.READ_ONLY, WRITABLE],
  [ControlState.PLAYING, PLAYER],
  [ControlState.PAUSED, PLAYER],
  [ControlState.BUFFERING, PLAYER],
  [ControlState.MUTED, PLAYER],
  [ControlState.REQUIRED, CONTROL],
  [ControlState.OPTIONAL, CONTROL],
  [ControlState.VALID, FORM_OR_FIELD],
  [ControlState.INVALID, FORM_OR_FIELD],
  [ControlState.USER_VALID, CONTROL],
  [ControlState.USER_INVALID, CONTROL],
  [ControlState.IN_RANGE, CONTROL],
  [ControlState.OUT_OF_RANGE, CONTROL]
]);

const namesByTag = new DerivedMap<string, string>();

// The class of a tag (`CheckBox` for `check-box`), the tags read once.
function classOf(tag: string) {
  const isUnread = namesByTag.size === 0;
  for (const [name, level] of isUnread ? Object.entries(levels) : []) {
    if (level.isComponent) {
      namesByTag.set(level.tag, name);
    }
  }

  return namesByTag.get(tag);
}

// The level of a class and of each class it extends.
function levelsOf(name: string) {
  const found: (typeof levels)[string][] = [];
  let level = levels[name];
  while (level !== undefined) {
    found.push(level);
    level = level.parent === null ? undefined : levels[level.parent];
  }

  return found;
}

/** Whether an element of a tag can be in a state; true for a tag the package does not know. */
export function canBeInState({ tag, state }: {
  tag: string | null;
  state: PseudoState;
}) {
  const name = tag === null ? undefined : classOf(tag);
  const facts = MEMBERS.get(state) ?? stateFactsOf(state);
  // A RadioButton has the event of a check box and is never in the state it tells
  const isRadio = tag === "radio-button" && state === ControlState.INDETERMINATE;
  if (isRadio) {
    return false;
  }

  const isUnknown = name === undefined || (facts.properties.length === 0 && facts.events.length === 0);
  if (isUnknown) {
    return true;
  }

  const wanted = new Set(facts.events.map(event => `on${event.toLowerCase()}`));
  return levelsOf(name).some(({ properties, events }) => (
    properties.some(property => facts.properties.includes(property)) || events.some(event => wanted.has(event))
  ));
}

// What every element may be given beside its WinUI members.
const COMMON_ATTRIBUTES: ReadonlySet<string> = new Set(["id", "class", "style", "name"]);

/** Whether an attribute (in lower case) says something to an element of a tag; true for a tag the package does not know. */
export function canHaveAttribute({ tag, name }: {
  tag: string | null;
  name: string;
}) {
  const type = tag === null ? undefined : classOf(tag);
  const isUnknown = type === undefined || COMMON_ATTRIBUTES.has(name);
  return isUnknown || levelsOf(type).some(({ properties, events, attached }) => (
    [...properties, ...events, ...Object.keys(attached)].some(member => member.toLowerCase() === name)
  ));
}
