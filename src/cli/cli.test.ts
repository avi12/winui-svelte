import { defineConfig } from "#src/config/define-config.js";
import { run, Verb } from "./run.ts";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { z } from "zod";

test("init scaffolds the minimal template and check accepts it", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "cli-"));
  await run({
     verb: Verb.INIT,
     root,
     args: [] 
  });
  assert.ok(existsSync(path.join(root, "winui.config.ts")));
  rmSync(path.join(root, "winui.config.ts"));
  writeFileSync(path.join(root, "winui.config.ts"), "export default { manifest: { name: 'Demo' } };");
  const line = await run({
     verb: Verb.CHECK,
     root,
     args: [] 
  });
  assert.match(line, /entrypoints\/background\.ts, entrypoints\/window\.ts/u);
});

test("submit refuses to run on its own", async () => {
  await assert.rejects(
          run({
     verb: Verb.SUBMIT,
     root: ".",
     args: [] 
  }), /release step/u
        );
});

test("winui build passes build.threadFormat and dev.threads from winui.config.ts to the build", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "cli-runner-"));
  mkdirSync(path.join(root, "entrypoints"));
  mkdirSync(path.join(root, "threads"));
  writeFileSync(
    path.join(root, "package.json"), JSON.stringify({
    name: "cli-runner",
    type: "module"
  })
  );
  writeFileSync(path.join(root, "entrypoints", "main.ts"), "export const started = true;\n");
  writeFileSync(path.join(root, "threads", "ui-thread.ts"), "export const ui = true;\n");
  writeFileSync(
    path.join(root, "winui.config.ts"),
    "export default { build: { threadFormat: \"runner\" }, dev: { threads: { ui: \"threads/ui-thread.ts\" } } };\n"
  );
  await run({
    verb: Verb.BUILD,
    root,
    args: []
  });
  const manifest = z.object({ entry: z.string() }).parse(JSON.parse(readFileSync(path.join(root, "dist-app", "runner", "ui.json"), "utf8")));
  assert.match(manifest.entry, /threads\/ui-thread\.ts$/u);
  rmSync(root, {
    recursive: true,
    force: true
  });
});

test("a thread format winui-svelte does not know is refused", () => {
  assert.throws(() => defineConfig(JSON.parse("{\"build\":{\"threadFormat\":\"chunks\"}}")), /threadFormat/u);
});
