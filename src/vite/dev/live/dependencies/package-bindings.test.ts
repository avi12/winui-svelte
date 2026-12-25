import { startModuleServer } from "#src/vite/dev/server.js";
import { WINDOW_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import assert from "node:assert/strict";
import fileSystem, { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { isPackageBinding } from "./package-bindings.ts";
import { OWN_PACKAGE_ROOT } from "./package-identity.ts";

const MANIFEST = "{ \"name\": \"winui-svelte\", \"version\": \"9.9.9\", \"type\": \"module\" }\n";
const BINDINGS = ["dist/winui.js", "dist/components/generated/bindings.js", "dist/bindings/Uri.js"];

test("the package's bindings are Node's to load in every copy of the package, and an app's file of that name is not", async () => {
  const parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-bindings-")));
  const root = path.join(parent, "app");
  const copies = [path.join(parent, "checkout"), path.join(root, "node_modules", "winui-svelte")];
  function write({ file, text }: {
    file: string;
    text: string;
  }) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }

  write({
    file: path.join(root, "package.json"),
    text: "{ \"name\": \"bindings-app\", \"version\": \"1.0.0\", \"type\": \"module\" }\n"
  });
  for (const copy of copies) {
    write({
      file: path.join(copy, "package.json"),
      text: MANIFEST
    });
    for (const binding of [...BINDINGS, "dist/other.js"]) {
      write({
        file: path.join(copy, binding),
        text: "export const value = 1;\n"
      });
    }
  }

  for (const binding of BINDINGS) {
    write({
      file: path.join(root, binding),
      text: "export const value = 1;\n"
    });
  }

  const server = await startModuleServer({ root });
  async function isExternal(file: string) {
    const url = `/@fs/${file.replaceAll("\\", "/")}`;
    const fetched = await server.environments[WINDOW_ENVIRONMENT]?.fetchModule(url, undefined, { cached: false });
    return fetched !== undefined && "externalize" in fetched;
  }

  try {
    for (const copy of copies) {
      for (const binding of BINDINGS) {
        assert.equal(await isExternal(path.join(copy, binding)), true, `${copy} ${binding}`);
      }

      assert.equal(await isExternal(path.join(copy, "dist/other.js")), false, copy);
    }

    for (const binding of BINDINGS) {
      assert.equal(await isExternal(path.join(root, binding)), false, `the app's ${binding}`);
    }

    assert.equal(await isExternal(path.join(OWN_PACKAGE_ROOT, "src", "winui.ts")), true);
  } finally {
    await server.close();
    rmSync(parent, {
      recursive: true,
      force: true
    });
  }
});

test("another copy's bindings are still known once the folder this code runs from is gone", context => {
  const binding = path.join(tmpdir(), "node_modules", "winui-svelte", "dist", "winui.js");
  assert.equal(isPackageBinding(binding), true);

  context.mock.method(fileSystem, "readFileSync", () => {
    throw new Error("the package was removed");
  });
  syncBuiltinESMExports();
  try {
    assert.equal(isPackageBinding(binding), true);
  } finally {
    context.mock.restoreAll();
    syncBuiltinESMExports();
  }
});
