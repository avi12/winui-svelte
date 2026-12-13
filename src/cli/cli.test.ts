import { run, Verb } from "./run.ts";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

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
