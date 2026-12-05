import { installWindowsAppRuntime } from "./runtime-install.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("the installer runs quietly, and only an existing full path is run", async () => {
  const runs: unknown[] = [];
  async function run({ file, parameters }: {
    file: string;
    parameters: readonly string[];
  }) {
    runs.push([file, ...parameters]);
  }

  await installWindowsAppRuntime({
    installer: process.execPath,
    run
  });
  assert.deepEqual(runs, [[process.execPath, "--quiet"]]);
  for (const installer of ["setup.exe", "C:\nosuchsetup.exe", import.meta.filename]) {
    await assert.rejects(
      installWindowsAppRuntime({
        installer,
        run
      }), TypeError
    );
  }

  assert.equal(runs.length, 1);
});
