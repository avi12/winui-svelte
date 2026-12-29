import { comparableModule, partModule } from "./part-module.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

globalThis.__WINUI_DEV__ = true;

test("the module of a part is the caller's file, whatever frames of an installed package's own (the hot swap forwarder) stand between", async context => {
  const root = mkdtempSync(path.join(tmpdir(), "winui-part-module-"));
  context.after(() => rmSync(root, {
    recursive: true,
    force: true
  }));
  const folder = path.join(root, "node_modules", "winui-svelte", "src", "vite", "hot-swap");
  mkdirSync(folder, { recursive: true });
  const wrapper = path.join(folder, "runtime.js");
  const definition = pathToFileURL(path.join(import.meta.dirname, "define-part.ts")).href;
  writeFileSync(wrapper, `import { definePart } from "${definition}";\nexport function wrapped(options) {\n  return definePart(options);\n}\n`);
  const { wrapped } = await import(pathToFileURL(wrapper).href);

  const part = wrapped({
    name: "window",
    start: () => undefined
  });

  assert.equal(partModule(part), comparableModule(import.meta.filename));
});
