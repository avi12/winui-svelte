import { invocationOf } from "./package-manager.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const NODE = "C:\node\node.exe";

test("a package manager that ships as a script runs through node", () => {
  assert.deepEqual(
    invocationOf({
      execPath: "C:npm\binnpm-cli.js",
      nodePath: NODE,
      args: ["run", "build"]
    }),
    {
      command: NODE,
      args: ["C:npm\binnpm-cli.js", "run", "build"]
    }
  );
});

test("the Bun executable is spawned directly", () => {
  assert.deepEqual(
    invocationOf({
      execPath: "C:bunbun.exe",
      nodePath: NODE,
      args: ["run", "build"]
    }),
    {
      command: "C:bunbun.exe",
      args: ["run", "build"]
    }
  );
});
