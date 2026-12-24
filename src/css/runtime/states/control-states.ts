import { isInLanguageRange } from "./language-range.ts";
import { isBuffering, isMuted, isPlayer, isPlaying, watchPlayer } from "./media-watch.ts";
import { watchAll, watchInherited } from "./property-watch.ts";
import { ControlState, LANGUAGE_STATE } from "#src/css/parse/selectors/parts/control-state.js";
import type { ReadProperty } from "#src/css/runtime/engine/runtime-types.js";
import type { StateSupport } from "#src/css/runtime/engine/state-support.js";
import { stateFactsOf } from "#src/css/translate/state/state-facts.js";
import type { PseudoState } from "#src/css/translate/types.js";
import { type FieldReport, fieldReportOf, watchField } from "#src/forms/fields/field-report.js";
import type { NativeValue } from "#src/winrt/native-value.js";

// The states a control's properties, its player or its form tell: which of
// WinUI's properties and events say that one changed, and how to read it.

const NOTHING_SELECTED = -1;
const RIGHT_TO_LEFT = 1;

type Reader = (read: ReadProperty) => boolean;

// A state the control's own properties and events tell.
function ownState({ state, isActive }: {
  state: PseudoState;
  isActive: Reader;
}) {
  return [state, {
    bindings: [],
    initially: isActive,
    watch: watched => watchAll({
      ...watched,
      ...stateFactsOf(state)
    })
  } satisfies StateSupport] as const;
}

// A state an element has from the ones that hold it: its direction and its language.
function inheritedState({ state, isActive }: {
  state: PseudoState;
  isActive: Reader;
}) {
  return [state, {
    bindings: [],
    initially: isActive,
    watch: watched => stateFactsOf(state).properties.flatMap(property => watchInherited({
      ...watched,
      property
    }))
  } satisfies StateSupport] as const;
}

function playerState({ state, isActive }: {
  state: PseudoState;
  isActive: Reader;
}) {
  return [state, {
    bindings: [],
    initially: isActive,
    watch: watchPlayer
  } satisfies StateSupport] as const;
}

function isWritable(read: ReadProperty) {
  const isReadOnly = read("isReadOnly");
  const isEditable = read("isEditable");
  const isField = read("placeholderText") !== undefined;
  const isTyped = isReadOnly === undefined ? (isEditable ?? isField) === true : isReadOnly === false;
  return isTyped && read("isEnabled") !== false;
}

function isBlank(read: ReadProperty) {
  const text = read("text") ?? read("password");
  const isUnselected = read("selectedIndex") === NOTHING_SELECTED;
  const isUndated = read("date") === null;
  const isUntyped = text === "";
  return isUntyped || isUndated || (isUnselected && text === undefined);
}

function isPlaceholderShown(read: ReadProperty) {
  const placeholder = read("placeholderText");
  const hasPlaceholder = typeof placeholder === "string" && placeholder !== "";
  return hasPlaceholder && isBlank(read);
}

function isLimit(value: NativeValue): value is number {
  return typeof value === "number" && Math.abs(value) < Number.MAX_VALUE;
}

// Whether a control's own value is past its own limits; null without a value or a limit
function isPastLimits(read: ReadProperty) {
  const value = read("value");
  const minimum = read("minimum");
  const maximum = read("maximum");
  const hasValue = typeof value === "number" && !Number.isNaN(value);
  const hasLimit = isLimit(minimum) || isLimit(maximum);
  if (!hasValue || !hasLimit) {
    return null;
  }

  const isUnder = isLimit(minimum) && value < minimum;
  return isUnder || (isLimit(maximum) && value > maximum);
}

const PLAIN_STATES: ReadonlyMap<PseudoState, StateSupport> = new Map<PseudoState, StateSupport>([
  ownState({
    state: ControlState.ENABLED,
    isActive: read => read("isEnabled") === true
  }),
  ownState({
    state: ControlState.READ_WRITE,
    isActive: isWritable
  }),
  ownState({
    state: ControlState.READ_ONLY,
    isActive: read => !isWritable(read)
  }),
  ownState({
    state: ControlState.PLACEHOLDER_SHOWN,
    isActive: isPlaceholderShown
  }),
  ownState({
    state: ControlState.INDETERMINATE,
    isActive: read => read("isIndeterminate") === true || read("isChecked") === null
  }),
  ownState({
    state: ControlState.OPEN,
    isActive: read => stateFactsOf(ControlState.OPEN).properties.some(property => read(property) === true)
  }),
  ownState({
    state: ControlState.POPOVER_OPEN,
    isActive: read => read("isOpen") === true
  }),
  ownState({
    state: ControlState.FULLSCREEN,
    isActive: read => read("isFullWindow") === true
  }),
  inheritedState({
    state: ControlState.LEFT_TO_RIGHT,
    isActive: read => read("flowDirection") !== RIGHT_TO_LEFT
  }),
  inheritedState({
    state: ControlState.RIGHT_TO_LEFT,
    isActive: read => read("flowDirection") === RIGHT_TO_LEFT
  }),
  playerState({
    state: ControlState.PLAYING,
    isActive: isPlaying
  }),
  playerState({
    state: ControlState.PAUSED,
    isActive: read => isPlayer(read) && !isPlaying(read)
  }),
  playerState({
    state: ControlState.BUFFERING,
    isActive: isBuffering
  }),
  playerState({
    state: ControlState.MUTED,
    isActive: isMuted
  })
]);

// What a form says, or for a range the control's own limits when it is in none.
const FIELD_STATES: ReadonlyMap<PseudoState, (input: {
  report: FieldReport | null;
  isPast: boolean | null;
}) => boolean> = new Map([
  [ControlState.REQUIRED, ({ report }) => report?.isRequired === true],
  [ControlState.OPTIONAL, ({ report }) => report?.isRequired === false],
  [ControlState.VALID, ({ report }) => report?.isValid === true],
  [ControlState.INVALID, ({ report }) => report?.isValid === false],
  [ControlState.USER_VALID, ({ report }) => report?.isAnswered === true && report.isValid],
  [ControlState.USER_INVALID, ({ report }) => report?.isAnswered === true && !report.isValid],
  [ControlState.IN_RANGE, ({ report, isPast }) => (report?.isOutOfRange ?? isPast) === false],
  [ControlState.OUT_OF_RANGE, ({ report, isPast }) => (report?.isOutOfRange ?? isPast) === true]
]);

function languageState(state: PseudoState) {
  const [, support] = inheritedState({
    state,
    isActive: read => isInLanguageRange({
      tag: String(read("language") ?? ""),
      range: state.slice(LANGUAGE_STATE.length)
    })
  });
  return support;
}

function fieldState({ control, isActive }: {
  control: object;
  isActive: NonNullable<ReturnType<typeof FIELD_STATES.get>>;
}) {
  return {
    bindings: [],
    initially: read => isActive({
      report: fieldReportOf(control),
      isPast: isPastLimits(read)
    }),
    watch: watched => [watchField(watched), ...watchAll({
      ...watched,
      properties: ["minimum", "maximum"],
      events: ["ValueChanged"]
    })]
  } satisfies StateSupport;
}

/** How the runtime learns a state of a control beyond the pointer's and the focus's; null for one it does not know. */
export function controlStateSupport({ state, control }: {
  state: PseudoState;
  control: object;
}) {
  const isLanguage = state.startsWith(LANGUAGE_STATE);
  if (isLanguage) {
    return languageState(state);
  }

  const isActive = FIELD_STATES.get(state);
  const isField = isActive !== undefined;
  return isField ? fieldState({
    control,
    isActive
  }) : PLAIN_STATES.get(state) ?? null;
}
