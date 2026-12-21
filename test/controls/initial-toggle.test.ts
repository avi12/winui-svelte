import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";

// The initial toggle example (examples/initial-toggle) in a real WinUI window,
// off screen and never activated: a ToggleSwitch on from the start, at mount
// and inside a block shown later under an entrance animation. Its props must
// be on the control before it is in the window (link-hold.ts), and the On
// state's own storyboard, which fades the "on" colours in over 83ms even in a
// XAML app, is put at its end on first load (settled-states.ts): every frame
// from the first layout shows the "on" colours fully opaque.
// Skipped where the Windows App SDK was not restored.

const TIMEOUT_MILLISECONDS = 300_000;
const LAYOUT_MILLISECONDS = 1000;
const FULLY_OPAQUE = 1;

const seenSchema = z.object({
  isOnAtAttach: z.boolean(),
  onOpacities: z.array(z.number())
});

const statsSchema = z.object({
  seen: z.record(z.string(), seenSchema)
});

function wait(milliseconds: number) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

test("a switch on from the start is drawn on from its first frame, with no transition", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/initial-toggle/main.ts" });
  try {
    await wait(LAYOUT_MILLISECONDS);
    await example.ask({
      command: {
        cmd: "show"
      },
      kind: "shown"
    });
    await wait(LAYOUT_MILLISECONDS);
    const stats = await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
    const { seen } = statsSchema.parse(stats);
    for (const name of ["mounted", "shown"]) {
      const record = seen[name];
      assert.ok(record, `the ${name} switch was attached`);
      assert.equal(record.isOnAtAttach, true, `the ${name} switch is on by the time the app's attachment runs (${JSON.stringify(record)})`);
      assert.ok(record.onOpacities.length > 0, `the ${name} switch was drawn`);
      assert.deepEqual(
        record.onOpacities.filter(opacity => opacity !== FULLY_OPAQUE),
        [],
        `the ${name} switch shows its "on" colours from the first frame (${record.onOpacities.join(", ")})`
      );
    }
  } finally {
    await example.stop();
  }
});
