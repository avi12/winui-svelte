import { ControlState } from "#src/css/parse/selectors/parts/control-state.js";
import { type RankedRule, statesOfRule } from "#src/css/translate/engine/cascade.js";
import { type Declaration, PseudoState, type Rule } from "#src/css/translate/types.js";

/** The states of the `CommonStates` group of a WinUI control template. */
export const CommonState = {
  NORMAL: "Normal",
  POINTER_OVER: "PointerOver",
  PRESSED: "Pressed",
  DISABLED: "Disabled"
} as const;

/** The states of the `FocusStates` group of a WinUI control template. */
export const FocusState = {
  FOCUSED: "Focused",
  UNFOCUSED: "Unfocused",
  POINTER_FOCUSED: "PointerFocused"
} as const;

/**
 * The CSS properties a template's own states override: its PointerOver and
 * Pressed states set the brushes of the template part, which beats the Style
 * setter of the same property on the control. These are the ones a state rule
 * hands to the template's visual states; every other property of a state rule
 * stays a Style setter, which the template leaves alone.
 */
export const VISUAL_STATE_MEMBERS: readonly string[] = ["background-color", "background-image", "color", "border-color"];

/**
 * The visual states each pseudo-class is, in the order the web names them.
 * `:focus` is both the keyboard and the pointer focus; `:focus-visible` is the
 * keyboard's alone. `:checked` has no entry: a CheckStates state is a
 * combination with the pointer states (`CheckedPointerOver`), which a single
 * pseudo-class cannot name.
 */
export const STATE_TARGETS: ReadonlyMap<PseudoState, readonly string[]> = new Map([
  [PseudoState.HOVER, [CommonState.POINTER_OVER]],
  [PseudoState.ACTIVE, [CommonState.PRESSED]],
  [PseudoState.DISABLED, [CommonState.DISABLED]],
  [PseudoState.FOCUS, [FocusState.FOCUSED, FocusState.POINTER_FOCUSED]],
  [PseudoState.FOCUS_VISIBLE, [FocusState.FOCUSED]]
]);

/** The template part of the Button family whose brushes its visual states set, by its name and its type. */
const CONTENT_PRESENTER = "content-presenter";

const COMMON_ONLY: ReadonlySet<string> = new Set(Object.values(CommonState));

/**
 * The controls whose template this drives, with the states each defines (read
 * from WinUI's generic.xaml): the Button family has the four `CommonStates`
 * and no `FocusStates`, so `:focus` on one stays a Style setter.
 */
const TEMPLATE_STATES: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["button", COMMON_ONLY],
  ["repeat-button", COMMON_ONLY],
  ["hyperlink-button", COMMON_ONLY],
  ["drop-down-button", COMMON_ONLY]
]);

/** What the runtime does with the rules of a templated control that has state rules. */
interface VisualStatePlan {
  /** The type of the template part the states change, which is also its name (`content-presenter`). */
  part: string;
  /** The rules for the Style route, without the declarations handed to the template. */
  rest: RankedRule[];
  /** The rules of each visual state, with only the declarations the template's states take. */
  states: Map<string, RankedRule[]>;
}

type StatedRule = Pick<Rule, "state" | "moreStates" | "notStates">;

// A template is in one state of a group at a time, so being in one says the
// control is in none of these, and in the one `:enabled` stands for.
const EXCLUSIVE: ReadonlySet<PseudoState> = new Set([PseudoState.DISABLED, PseudoState.ACTIVE]);
// The state that decides when a rule asks for several: a pressed button is hovered too.
const BY_STRENGTH: readonly PseudoState[] = [
  PseudoState.DISABLED,
  PseudoState.ACTIVE,
  PseudoState.HOVER,
  PseudoState.FOCUS_VISIBLE,
  PseudoState.FOCUS
];

/** The visual state a rule belongs to, when a template has one for any of the states it asks for. */
function visualStateOf({ rule, available }: {
  rule: StatedRule;
  available: ReadonlySet<string>;
}) {
  const asked = [...rule.state === null ? [] : [rule.state], ...rule.moreStates ?? []];
  const state = BY_STRENGTH.find(each => {
    const targets = STATE_TARGETS.get(each);
    return asked.includes(each) && targets?.every(target => available.has(target)) === true;
  });
  return state === undefined ? null : {
    state,
    targets: STATE_TARGETS.get(state) ?? []
  };
}

// What a rule still asks for once the template is in the visual state.
function remainingStates({ rule, state }: {
  rule: StatedRule;
  state: PseudoState;
}) {
  const asked = [...rule.state === null ? [] : [rule.state], ...rule.moreStates ?? []];
  const isUsable = state !== PseudoState.DISABLED;
  const implied: ReadonlySet<PseudoState> = new Set([state, ...isUsable ? [ControlState.ENABLED] : [], ...state === PseudoState.ACTIVE ? [PseudoState.HOVER] : []]);
  return {
    state: null,
    moreStates: asked.filter(each => !implied.has(each)),
    notStates: (rule.notStates ?? []).filter(each => each === state || !EXCLUSIVE.has(each))
  };
}

function withDeclarations({ ranked, declarations, states }: {
  ranked: RankedRule;
  declarations: Declaration[];
  states: StatedRule;
}) {
  return {
    ...ranked,
    rule: {
      ...ranked.rule,
      ...states,
      declarations
    }
  } satisfies RankedRule;
}

/** Whether a rule hands its brushes to the element's template, not to its Style. */
export function isTemplateDriven({ elementType, rule }: {
  elementType: string;
  rule: StatedRule;
}) {
  return visualStateOf({
    rule,
    available: TEMPLATE_STATES.get(elementType) ?? new Set()
  }) !== null;
}

/**
 * Splits the rules that match a control by where they go: a `:hover`,
 * `:active` or `:disabled` rule's brushes to the visual states of the control's
 * template, everything else to its Style. Null for a control whose template is
 * not driven.
 */
export function planVisualStates({ elementType, rules }: {
  elementType: string;
  rules: readonly RankedRule[];
}) {
  const available = TEMPLATE_STATES.get(elementType);
  const isDriven = available !== undefined;
  if (!isDriven) {
    return null;
  }

  const plan: VisualStatePlan = {
    part: CONTENT_PRESENTER,
    rest: [],
    states: new Map()
  };
  for (const ranked of rules) {
    const { rule } = ranked;
    const visual = visualStateOf({
      rule,
      available
    });
    const isKept = visual === null;
    if (isKept) {
      plan.rest.push(ranked);
      continue;
    }

    const diverted = rule.declarations.filter(({ property }) => VISUAL_STATE_MEMBERS.includes(property));
    const kept = rule.declarations.filter(({ property }) => !VISUAL_STATE_MEMBERS.includes(property));
    const hasKept = kept.length > 0;
    if (hasKept) {
      plan.rest.push(
        withDeclarations({
          ranked,
          declarations: kept,
          states: rule
        })
      );
    }

    const hasDiverted = diverted.length > 0;
    if (!hasDiverted) {
      continue;
    }

    const states = remainingStates({
      rule,
      state: visual.state
    });
    const isAsking = statesOfRule(states).length > 0;
    if (isAsking) {
      // Sets nothing: it has the element listen for what the template does not tell
      plan.rest.push(
        withDeclarations({
          ranked,
          declarations: [],
          states
        })
      );
    }

    for (const target of visual.targets) {
      plan.states.set(target, [...plan.states.get(target) ?? [], withDeclarations({
        ranked,
        declarations: diverted,
        states
      })]);
    }
  }

  return plan;
}
