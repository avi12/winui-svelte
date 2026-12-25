import { heldPackageOf, installedVersion } from "./held-packages.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";

test("the packages a thread never swaps are known by their place in node_modules, scoped ones too", () => {
  const modules = path.join(path.resolve("app"), "node_modules");
  assert.equal(heldPackageOf(path.join(modules, "svelte", "src", "index.js"))?.name, "svelte");
  assert.equal(heldPackageOf(path.join(modules, "@microsoft", "dynwinrt", "dist", "index.js"))?.name, "@microsoft/dynwinrt");
  assert.equal(heldPackageOf(path.join(modules, "@microsoft", "other", "svelte", "index.js")), undefined);
  assert.equal(heldPackageOf(path.join(modules, "winui-svelte", "dist", "index.js")), undefined);
  assert.equal(heldPackageOf(path.join(modules, "svelte", "node_modules", "inner", "index.js")), undefined);
});

test("the version a module would load is the nearest package of the name installed above it", () => {
  assert.equal(
    installedVersion({
    name: "no-such-package-installed",
    file: path.resolve("src", "x.ts")
  }), undefined
  );
  assert.equal(
    typeof installedVersion({
    name: "zod",
    file: path.resolve("src", "x.ts")
  }), "string"
  );
});
