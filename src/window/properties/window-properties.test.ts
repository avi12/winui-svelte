import { setWindowProperty, windowPropertyText } from "./window-properties.ts";
import { bindDll, I32, POINTER, U32 } from "#src/win32/win32-calls.js";
import assert from "node:assert/strict";
import { after, test } from "node:test";

// The real shell over a window of this process that is never shown.

const user32 = bindDll({
  dll: "user32.dll",
  functions: {
    create: ["CreateWindowExW", [U32, POINTER, POINTER, U32, I32, I32, I32, I32, POINTER, POINTER, POINTER, POINTER], POINTER],
    destroy: ["DestroyWindow", [POINTER], I32]
  }
});
const hwnd = user32.create(0, "STATIC", null, 0, 0, 0, 0, 0, null, null, null, null);
after(() => user32.destroy(hwnd));

const COPILOT_KEY = {
  formatId: "38652BCA-4329-4E74-86F9-39CF29345EEA",
  propertyId: 2
};

test("a number is set, read back as its text, and removed", () => {
  const key = COPILOT_KEY;
  setWindowProperty({
    hwnd,
    key,
    value: 0x80_01
  });
  assert.equal(
    windowPropertyText({
    hwnd,
    key
  }), "32769"
  );
  assert.equal(
    windowPropertyText({
    hwnd,
    key: {
      ...key,
      propertyId: 3
    }
  }), "", "another number of the same set is not set"
  );

  setWindowProperty({
    hwnd,
    key,
    value: null
  });
  assert.equal(
    windowPropertyText({
    hwnd,
    key
  }), ""
  );
});

test("a text is set and read back", () => {
  const key = {
    formatId: "9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3",
    propertyId: 5
  };
  setWindowProperty({
    hwnd,
    key,
    value: "WinuiSvelte.WindowPropertiesTest"
  });
  assert.equal(
    windowPropertyText({
    hwnd,
    key
  }), "WinuiSvelte.WindowPropertiesTest"
  );
});

for (const value of [-1, 1.5, 2 ** 32, Number.NaN]) {
  test(`${value} is refused`, () => {
    assert.throws(() => setWindowProperty({
      hwnd,
      key: COPILOT_KEY,
      value
    }), RangeError);
  });
}

test("a handle that is no window is refused", () => {
  assert.throws(() => setWindowProperty({
    hwnd: 0x1n,
    key: COPILOT_KEY,
    value: 1
  }), /0x80070578/u);
});
