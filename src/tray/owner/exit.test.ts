import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

// A thread asleep in native code cannot be interrupted, so a process must still end once the window is gone.

const TIMEOUT_MILLISECONDS = 30_000;
const MODULE = JSON.stringify(new URL("./threaded-owner.ts", import.meta.url).href);

for (const ending of ["", "process.exit(0);"]) {
  test(`a process ends after its threaded owner is destroyed ${ending}`, () => {
    const script = `
      const { createThreadedOwner } = await import(${MODULE});
      const owner = createThreadedOwner();
      const hwnd = owner.create();
      owner.listen?.(hwnd, { onMessage() {}, onShellChange() {} });
      owner.destroy(hwnd);
      ${ending}
    `;
    const { status, stderr } = spawnSync(process.execPath, ["--input-type=module", "--eval", script], {
      timeout: TIMEOUT_MILLISECONDS
    });
    assert.equal(status, 0, stderr.toString());
  });
}
