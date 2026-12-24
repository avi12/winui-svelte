import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { exportAliases, ExportTarget } from "#scripts/export-aliases.ts";
import { isBun } from "#src/runtime/runtime-engine.js";
import { buildApp } from "#src/vite/build.js";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

// The latest JavaScript (examples/javascript) in a real window of a built app: a text import, `using` in a component's
// module script and in a function, and the built-ins `installBuiltIns` adds to the window's thread. Built from the
// package's sources, and run as a bundle and as the app's own executable.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const EXAMPLE_FOLDER = path.join(PACKAGE_ROOT, "examples", "javascript");
const TIMEOUT_MILLISECONDS = 300_000;
const REPORT_MILLISECONDS = 200_000;
const EXECUTABLE = "javascript.exe";

async function assertReport(example: ExampleProcess) {
  try {
    // The window reports by itself, once it has rendered
    const report = await example.ask({
      command: {
         cmd: "none" 
      },
      kind: "javascript",
      timeoutMilliseconds: REPORT_MILLISECONDS
    });
    assert.deepEqual(report, {
      kind: "javascript",
      text: "Text from a file module",
      rows: "1+2 handler 3",
      sum: 0.6,
      log: ["open module", "close module", "open handler", "close handler"]
    });
  } finally {
    example.kill();
    await example.exited;
  }
}

async function withBuild({ isExecutable, isMinified, run }: {
  isExecutable: boolean;
  isMinified: boolean;
  run: (outDirectory: string) => Promise<void>;
}) {
  const outDirectory = mkdtempSync(path.join(tmpdir(), "winui-javascript-"));
  try {
    await buildApp({
      root: PACKAGE_ROOT,
      entries: {
        main: path.join(EXAMPLE_FOLDER, "main.ts"),
        window: path.join(EXAMPLE_FOLDER, "window.ts")
      },
      outDirectory,
      isMinified,
      ...isExecutable && {
        executable: {
          fileName: EXECUTABLE,
          nodeExecutable: process.execPath
        }
      },
      config: {
        resolve: {
          alias: exportAliases(ExportTarget.SOURCE)
        }
      }
    });
    await run(outDirectory);
  } finally {
    rmSync(outDirectory, {
      recursive: true,
      force: true
    });
  }
}

for (const isMinified of [false, true]) {
  test(`a window of a ${isMinified ? "minified " : ""}bundle shows a text file, disposes what it opened, and has the built-ins its engine lacks`, {
    skip: !IS_WINDOWS_APP_SDK_RESTORED,
    timeout: TIMEOUT_MILLISECONDS
  }, () => withBuild({
    isExecutable: false,
    isMinified,
    run: outDirectory => assertReport(ExampleProcess.startBundle({ file: path.join(outDirectory, "main.js") }))
  }));
}

test("so does the app's own executable", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED || isBun(),
  timeout: TIMEOUT_MILLISECONDS
}, () => withBuild({
  isExecutable: true,
  isMinified: false,
  run: outDirectory => assertReport(ExampleProcess.startExecutable({ file: path.join(outDirectory, EXECUTABLE) }))
}));
