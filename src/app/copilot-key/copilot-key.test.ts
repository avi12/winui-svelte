import { COPILOT_KEY_MESSAGE, COPILOT_KEY_PROPERTY, CopilotKeyTrigger, copilotKeyTriggerOf } from "./copilot-key.ts";
import { numberVariantBytes, propertyKeyBytes } from "#src/win32/property-bytes.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const HWND = 0x50n;

function messageWith(change: object = {}) {
  return {
    hwnd: HWND,
    id: COPILOT_KEY_MESSAGE,
    wParam: 0n,
    lParam: 0n,
    ...change
  };
}

for (const [wParam, trigger] of [
  [0n, CopilotKeyTrigger.TAP],
  [1n, CopilotKeyTrigger.HOLD_START],
  [2n, CopilotKeyTrigger.HOLD_STOP],
  [0xFF_FF_FF_FF_00_00_00_01n, CopilotKeyTrigger.HOLD_START]
] as const) {
  test(`wParam ${wParam} is trigger ${trigger}`, () => {
    assert.equal(
      copilotKeyTriggerOf({
      message: messageWith({ wParam }),
      hwnd: HWND
    }), trigger
    );
  });
}

for (const [name, change] of [
  ["a number the manifest does not declare", { wParam: 3n }],
  ["another message", { id: COPILOT_KEY_MESSAGE + 1 }],
  ["another window's message", { hwnd: HWND + 1n }],
  ["a message of the thread", { hwnd: 0n }]
] as const) {
  test(`${name} is no trigger`, () => {
    assert.equal(
      copilotKeyTriggerOf({
      message: messageWith(change),
      hwnd: HWND
    }), undefined
    );
  });
}

test("the request is the key and the number of Microsoft's sample, byte for byte", () => {
  assert.equal(propertyKeyBytes(COPILOT_KEY_PROPERTY).toString("hex"), "ca2b65382943744e86f939cf29345eea02000000");
  assert.equal(numberVariantBytes(COPILOT_KEY_MESSAGE).subarray(0, 12).toString("hex"), "170000000000000001800000");
});
