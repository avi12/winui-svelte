import type { CssNative, ReadProperty } from "./runtime-types.ts";
import { PseudoState } from "#src/css/translate/types.js";

const UNFOCUSED = 0;
const KEYBOARD_FOCUS = 2;

interface StateBinding {
  event: string;
  isActive(read: ReadProperty): boolean;
}

/** How the runtime learns that a control is in a state. */
export interface StateSupport {
  bindings: StateBinding[];
  initially?(read: ReadProperty): boolean;
  /**
   * For a state no event of the control's own tells: calls `changed` whenever
   * `initially` may answer otherwise. Returns what stops listening; none when
   * the control is never in the state.
   */
  watch?(input: {
    control: object;
    native: CssNative;
    changed: () => void;
  }): (() => void)[];
}

/** Whether a rule applies in every state. */
export function isAlways() {
  return true;
}

function isNever() {
  return false;
}

// A control is focused when a part of its template is (the box in a NumberBox);
// a panel only when it is itself.
function isFocused(read: ReadProperty) {
  const isControl = read("isEnabled") !== undefined;
  return isControl || read("focusState") !== UNFOCUSED;
}

// GotFocus and LostFocus are routed events that bubble, so an element hears its
// descendants' focus as well as its own: what `:focus-within` asks.
const focusWithinBindings: StateBinding[] = [
  {
    event: "GotFocus",
    isActive: isAlways
  },
  {
    event: "LostFocus",
    isActive: isNever
  }
];

// The WinUI events that say a control is in a state. A control handles some
// pointer events itself (a Button marks PointerPressed handled), so `:active`
// only works on controls that leave them to the tree.
export const stateSupport: ReadonlyMap<PseudoState, StateSupport> = new Map<PseudoState, StateSupport>([
  [PseudoState.HOVER, {
    bindings: [
      {
        event: "PointerEntered",
        isActive: isAlways
      },
      {
        event: "PointerExited",
        isActive: isNever
      }
    ]
  }],
  [PseudoState.ACTIVE, {
    bindings: [
      {
        event: "PointerPressed",
        isActive: isAlways
      },
      {
        event: "PointerReleased",
        isActive: isNever
      },
      {
        event: "PointerCanceled",
        isActive: isNever
      },
      {
        event: "PointerCaptureLost",
        isActive: isNever
      }
    ]
  }],
  [PseudoState.FOCUS, {
    bindings: [
      {
        event: "GotFocus",
        isActive: isFocused
      },
      {
        event: "LostFocus",
        isActive: isNever
      }
    ]
  }],
  [PseudoState.FOCUS_WITHIN, { bindings: focusWithinBindings }],
  [PseudoState.FOCUS_VISIBLE, {
    bindings: [
      {
        event: "GotFocus",
        isActive: read => read("focusState") === KEYBOARD_FOCUS
      },
      {
        event: "LostFocus",
        isActive: isNever
      }
    ]
  }],
  [PseudoState.DISABLED, {
    bindings: [{
      event: "IsEnabledChanged",
      isActive: read => read("isEnabled") === false
    }],
    initially: read => read("isEnabled") === false
  }],
  [PseudoState.CHECKED, {
    bindings: [
      {
        event: "Checked",
        isActive: isAlways
      },
      {
        event: "Unchecked",
        isActive: isNever
      },
      {
        event: "Indeterminate",
        isActive: isNever
      },
      {
        event: "Toggled",
        isActive: read => read("isOn") === true
      }
    ],
    initially: read => read("isChecked") === true || read("isOn") === true
  }]
]);
