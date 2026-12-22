import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED, reportedNumber } from "#test/support/example-process.ts";
import { exportAliases, ExportTarget } from "#scripts/export-aliases.ts";
import { filesIn } from "#scripts/files-in.ts";
import { buildApp } from "#src/vite/build.js";
import type { SelfContainedOptions } from "#src/vite/build.js";
import { isBun } from "#src/runtime/runtime-engine.js";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

// The production path: the production example (examples/production) built to
// a bundle by `buildApp` and run under plain Node, with no Vite dev server and
// no Svelte compiler, in a real WinUI window off screen. The window shows the
// host's state (the package's rune modules, compiled into the bundle), labels
// a control by reference, styles a ComboBox's items by class (which a
// minifier would break by renaming classes) and gives a Button a `resources`
// prop (which needs the resource catalogue the build writes beside the
// bundle). The bundle is built into the system temp folder, away from
// the package and its node_modules, so the build must carry everything the
// app reads at run time. Run through `bun run test:windows`.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const EXAMPLE_FOLDER = path.join(PACKAGE_ROOT, "examples", "production");
const TIMEOUT_MILLISECONDS = 300_000;
// What a bundle for Node alone must not reach for at start.
const compilerImport = /from\s*["'](?:svelte\/compiler|vite)["']/u;
const runeCall = /=\s*\$state\(/u;

// Where Node finds the native module for the bundle: the folder's own copy, or a
// node_modules above it, which would hide a missing piece.
function nativeModuleOf(outDirectory: string) {
  return createRequire(path.join(outDirectory, "main.js")).resolve("@microsoft/dynwinrt");
}

async function buildExample({ isMinified, selfContained, executableName }: {
  isMinified: boolean;
  selfContained?: SelfContainedOptions;
  executableName?: string;
}) {
  const outDirectory = mkdtempSync(path.join(tmpdir(), isMinified ? "minified-" : "plain with spaces-"));
  await buildApp({
    root: PACKAGE_ROOT,
    entries: {
      main: path.join(EXAMPLE_FOLDER, "main.ts"),
      window: path.join(EXAMPLE_FOLDER, "window.ts")
    },
    outDirectory,
    isMinified,
    ...(selfContained === undefined ? {} : { selfContained }),
    ...executableName !== undefined && {
      executable: {
        fileName: executableName,
        nodeExecutable: process.execPath
      }
    },
    config: {
      resolve: {
        alias: exportAliases(ExportTarget.BUILT)
      }
    }
  });
  return outDirectory;
}

for (const isMinified of [false, true]) {
  test(`the example built ${isMinified ? "minified" : "unminified"} runs under plain Node`, {
    skip: !IS_WINDOWS_APP_SDK_RESTORED,
    timeout: TIMEOUT_MILLISECONDS
  }, async () => {
    const outDirectory = await buildExample({ isMinified });
    try {
      const sources = filesIn(outDirectory).filter(file => file.endsWith(".js")).map(file => readFileSync(file, "utf8"));
      assert.ok(sources.every(source => !compilerImport.test(source)), "the bundle imports the Svelte compiler or Vite");
      assert.ok(sources.every(source => !runeCall.test(source)), "a rune module was left uncompiled");
      assert.ok(
        nativeModuleOf(outDirectory).startsWith(outDirectory),
        "the native module is not the output folder's own copy"
      );

      const example = ExampleProcess.startBundle({ file: path.join(outDirectory, "main.js") });
      try {
        const opened = await example.ask({
          command: {
            cmd: "none"
          },
          kind: "view",
          isWanted: report => report["count"] === 0 && report["isLabelled"] === true
        });
        assert.equal(opened["isResourceApplied"], true, "the resources prop was not applied in the built app");
        assert.equal(
          reportedNumber({
            report: opened,
            field: "count"
          }), 0
        );
        await example.ask({
          command: {
            cmd: "increment"
          },
          kind: "view",
          isWanted: report => report["count"] === 1
        });
        assert.equal(await example.stop(), true, "the app did not leave when its window closed");
        assert.equal(await example.exited, 0);
      } finally {
        example.kill();
      }
    } finally {
      rmSync(outDirectory, {
        recursive: true,
        force: true
      });
    }
  });
}

test("the example built self-contained runs on its own executable and runtime", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const outDirectory = await buildExample({
    isMinified: false,
    selfContained: {}
  });
  try {
    const example = ExampleProcess.startBundle({
      file: path.join(outDirectory, "main.js"),
      executable: path.join(outDirectory, "app.exe")
    });
    try {
      await example.ask({
        command: {
          cmd: "none"
        },
        kind: "view",
        isWanted: report => report["count"] === 0 && report["isResourceApplied"] === true
      });
    } finally {
      await example.stop();
    }
  } finally {
    rmSync(outDirectory, {
      recursive: true,
      force: true,
      maxRetries: 5
    });
  }
});

for (const [name, selfContained] of [
  ["", undefined],
  [" and runtime", {}]
] as const) {
  test(`the example built as a single executable opens its window with its own program${name}`, {
    skip: !IS_WINDOWS_APP_SDK_RESTORED || isBun(),
    timeout: TIMEOUT_MILLISECONDS
  }, async () => {
    const executableName = "my example.exe";
    const outDirectory = await buildExample({
      isMinified: false,
      executableName,
      ...selfContained !== undefined && {
         selfContained 
      }
    });
    try {
      const example = ExampleProcess.startExecutable({ file: path.join(outDirectory, executableName) });
      try {
        await example.ask({
          command: {
            cmd: "increment"
          },
          kind: "view",
          isWanted: report => report["count"] === 1 && report["isResourceApplied"] === true
        });
        assert.equal(await example.stop(), true, "the app did not leave when its window closed");
        assert.equal(await example.exited, 0);
      } finally {
        example.kill();
      }
    } finally {
      rmSync(outDirectory, {
        recursive: true,
        force: true,
        maxRetries: 5
      });
    }
  });
}
