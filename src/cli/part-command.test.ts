import { partCommand } from "./part-command.ts";
import { definePart, PartRerun } from "#src/entrypoints/parts/define-part.js";
import { runParts } from "#src/entrypoints/parts/run-parts.js";
import { commitSwap } from "#src/dev/runtime/swap-report.js";
import { partsRegistry } from "#src/entrypoints/parts/part-group.js";
import { controlPipePrefix, DEV_CONTROL_VARIABLE } from "#src/dev/kernel/protocol.js";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

globalThis.__WINUI_DEV__ = true;

test("winui part lists the parts and runs a pending one through the control pipe", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "part-command-"));
  process.env[DEV_CONTROL_VARIABLE] = controlPipePrefix(root);
  const events: string[] = [];
  const asked = (text: string) => Object.assign(
                                    definePart({
    name: "migrations",
    rerun: PartRerun.ASKED,
    start: () => events.push("start migrations")
  }), { start: Object.assign(() => events.push("start migrations"), { toString: () => text }) }
                                  );
  let parts = [asked("v1")];
  await runParts({
    name: "app",
    parts: () => parts,
    report: () => undefined
  });
  parts = [asked("v2")];
  await runParts({
    name: "app",
    parts: () => parts
  });
  commitSwap({ modules: [] });
  await partsRegistry().groups.get("app")?.queue;
  events.length = 0;

  function asking(name: string) {
    return {
      root,
      args: [name]
    };
  }

  const listed = await partCommand({
    root,
    args: []
  });
  assert.match(listed, /app\/migrations\s+pending \(changed\)\s+rerun: asked/u);

  const ran = await partCommand(asking("migrations"));
  assert.equal(ran, "part migrations ran");
  assert.deepEqual(events, ["start migrations"]);
  assert.equal(await partCommand(asking("migrations")), "part migrations ran (it was not pending)");
  assert.deepEqual(events, ["start migrations", "start migrations"]);
  await assert.rejects(partCommand(asking("missing")), /No part named missing/u);
  const elsewhere = {
    root: path.join(root, "other"),
    args: []
  };
  await assert.rejects(partCommand(elsewhere), /No dev run with parts/u);
});
