import type { pixelAt } from "#src/win2d/canvas/resources.js";
import assert from "node:assert/strict";

type Color = ReturnType<typeof pixelAt>;

/** How far a channel may be from the color asked for: drawing rounds. */
export const SLACK = 3;

/** Checks a pixel, near enough. */
export function assertColor({ actual, expected }: {
  actual: Color;
  expected: Pick<Color, "a" | "r" | "g" | "b">;
}) {
  for (const channel of ["a", "r", "g", "b"] as const) {
    assert.ok(Math.abs(actual[channel] - expected[channel]) <= SLACK, `${JSON.stringify(actual)} is not ${JSON.stringify(expected)}`);
  }
}
