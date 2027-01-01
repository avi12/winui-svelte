import { hotSwap } from "./plugin.ts";
import { namePackageFolder, PACKAGE_CODE_FOLDER, PACKAGE_FOLDERS_VARIABLE } from "./package-folders.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { parseAst } from "vite";

// Which modules the hot swap rewrites as the app's: none of the package's own code, in whichever folder a thread runs it from.

const ENVIRONMENT = "window";
const SWAP_PLUGIN = "winui-svelte:hot-swap";
const CODE = "export const answer = 42;\n";

function rewritten(id: string) {
  const swap = hotSwap(ENVIRONMENT).find(({ name }) => name === SWAP_PLUGIN);
  const transform = swap?.transform;
  if (typeof transform !== "function") {
    throw new TypeError("the swap plugin transforms with a function");
  }

  const context: ThisParameterType<typeof transform> = Object.assign(Object.create(null), { parse: parseAst });
  return transform.call(context, CODE, id, {
    moduleType: "js",
    rawId: id,
    attributes: {},
    phase: "evaluation"
  });
}

test("the package's own tooling code is not taken for the app's, in a folder this copy of the package is not in", () => {
  const saved = process.env[PACKAGE_FOLDERS_VARIABLE];
  const elsewhere = path.join(import.meta.dirname, "..", "..", ".verify", "linked", "dist");
  try {
    process.env[PACKAGE_FOLDERS_VARIABLE] = elsewhere;
    assert.equal(rewritten(path.join(elsewhere, "vite", "hot-swap", "runtime.js")), null);
    assert.equal(rewritten(path.join(elsewhere, "vite", "dev", "server.js")), null);
    assert.notEqual(rewritten(path.join(elsewhere, "window", "host.js")), null);
  } finally {
    if (saved === undefined) {
      delete process.env[PACKAGE_FOLDERS_VARIABLE];
    } else {
      process.env[PACKAGE_FOLDERS_VARIABLE] = saved;
    }
  }
});

test("a folder that is this copy's own is named for the other copies of the package too", () => {
  const saved = process.env[PACKAGE_FOLDERS_VARIABLE];
  try {
    delete process.env[PACKAGE_FOLDERS_VARIABLE];
    namePackageFolder(PACKAGE_CODE_FOLDER);
    assert.equal(process.env[PACKAGE_FOLDERS_VARIABLE], PACKAGE_CODE_FOLDER);
  } finally {
    if (saved === undefined) {
      delete process.env[PACKAGE_FOLDERS_VARIABLE];
    } else {
      process.env[PACKAGE_FOLDERS_VARIABLE] = saved;
    }
  }
});
