import type { ThreadMessage } from "#src/window/host/message-hooks.js";
import { setWindowProperty } from "#src/window/properties/window-properties.js";

// The fast path of the Copilot key (Win+C): the app the person chose for the
// key asks for a window message instead of a new process for each press.
// Not in the export map yet: that Windows delivers the message to a window of
// this package has not been seen with the real key (examples/copilot-key).
// https://learn.microsoft.com/windows/apps/develop/windows-integration/copilot-key-state

/** The property that names the message, from Microsoft's sample. */
export const COPILOT_KEY_PROPERTY = {
  formatId: "38652bca-4329-4e74-86f9-39cf29345eea",
  propertyId: 2
} as const;

/** The message a window asks for: WM_APP + 1, as in Microsoft's sample. */
export const COPILOT_KEY_MESSAGE = 0x80_01;

const PARAMETER_BITS = 32;

/**
 * What the key did: the `MessageWParam` the package's manifest gives
 * `SingleTap`, `PressAndHoldStart` and `PressAndHoldStop`. Windows starts a hold
 * after 300 ms.
 */
export const CopilotKeyTrigger = {
  TAP: 0,
  HOLD_START: 1,
  HOLD_STOP: 2
} as const;

/** One of the things the Copilot key does. */
export type CopilotKeyTrigger = (typeof CopilotKeyTrigger)[keyof typeof CopilotKeyTrigger];

/**
 * Asks Windows to tell a window of the presses of the Copilot key. It counts
 * while the window exists and the app is the one chosen for the key.
 *
 * @param hwnd - The handle of a top-level window.
 */
export function requestCopilotKeyMessages(hwnd: bigint) {
  setWindowProperty({
    hwnd,
    key: COPILOT_KEY_PROPERTY,
    value: COPILOT_KEY_MESSAGE
  });
}

/**
 * Takes the request back, so Windows starts the app by its link again.
 *
 * @param hwnd - The window that asked.
 */
export function stopCopilotKeyMessages(hwnd: bigint) {
  setWindowProperty({
    hwnd,
    key: COPILOT_KEY_PROPERTY,
    value: null
  });
}

/**
 * What the Copilot key did, from a message of a window that asked for them.
 *
 * @param options - The message, and the window that asked.
 * @returns The trigger; undefined for another message, another window, or a number the manifest does not declare.
 */
export function copilotKeyTriggerOf({ message, hwnd }: {
  readonly message: ThreadMessage;
  readonly hwnd: bigint;
}) {
  const isKeyMessage = message.hwnd === hwnd && message.id === COPILOT_KEY_MESSAGE;
  const parameter = Number(BigInt.asUintN(PARAMETER_BITS, message.wParam));
  return isKeyMessage
    ? Object.values(CopilotKeyTrigger).find(trigger => trigger === parameter)
    : undefined;
}
