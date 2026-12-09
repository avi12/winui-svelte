import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// The Direct3D example (examples/direct3d) in a real WinUI window, off screen
// and never activated: its SwapChainPanel takes the swap chain and the frame
// has the panel's size. Skipped where the Windows App SDK was not restored or
// the addon was not built. The drawing itself is proved without a window in
// src/direct3d/context.test.ts.

const TIMEOUT_MILLISECONDS = 300_000;
const ADDON = path.join(import.meta.dirname, "..", "..", "direct3d-native", `winui-svelte-direct3d.win32-${process.arch}-msvc.node`);

test("a SwapChainPanel is drawn by a pipeline", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED || !existsSync(ADDON),
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/direct3d/main.ts" });
  try {
    const stats = await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats",
      isWanted: report => Number(report["width"]) > 1
    });
    assert.deepEqual(stats["pixel"], [255, 0, 0, 255]);
  } finally {
    await example.stop();
  }
});
