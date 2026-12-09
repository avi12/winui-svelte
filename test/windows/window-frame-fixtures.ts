import type { Report } from "#test/support/example-process.ts";
import { reportedNumber } from "#test/support/example-process.ts";
import type { Json } from "#src/messaging/json.js";
import assert from "node:assert/strict";

// The window frame example (examples/window-frame) in a real WinUI window, off
// screen and never activated. Skipped where the Windows App SDK was not
// restored.
export 
const TIMEOUT_MILLISECONDS = 300_000;

export function recordOf(value: Json | undefined) {
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value), "the report carries a record");
  return value;
}

export function boundsOf(report: Report) {
  const bounds = recordOf(report["bounds"]);
  return {
    x: reportedNumber({
      report: bounds,
      field: "x"
    }),
    y: reportedNumber({
      report: bounds,
      field: "y"
    }),
    width: reportedNumber({
      report: bounds,
      field: "width"
    }),
    height: reportedNumber({
      report: bounds,
      field: "height"
    })
  };
}

// Not a background run: the background style bits would hide what the props
// set. The window is still off the user's desktop (the test desktop), and
// activate={false} keeps it from taking focus.
export const FOREGROUND = { WINUI_SVELTE_BACKGROUND: "0" };
