import type { ReadProperty } from "./runtime-types.ts";
import { PseudoState } from "#src/css/translate/types.js";

const KEYBOARD_FOCUS = 2;

interface StateBinding {
  event: string;
  isActive(read: ReadProperty): boolean;
}

interface StateSupport {
  bindings: StateBinding[];
  initially?(read: ReadProperty): boolean;
}

/** Whether a rule applies in every state. */
export function isAlways() {
  return true;
}

function isNever() {
  return false;
}

// GotFocus and LostFocus are routed events that bubble, so an element hears its
// descendants' focus as well as its own: what `:focus-within` asks.
const focusBindings: StateBinding[] = [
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
  [PseudoState.FOCUS, { bindings: focusBindings }],
  [PseudoState.FOCUS_WITHIN, { bindings: focusBindings }],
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
        event: "Toggled",
        isActive: read => read("isOn") === true
      }
    ],
    initially: read => read("isChecked") === true || read("isOn") === true
  }]
]);
