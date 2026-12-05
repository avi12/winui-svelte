import { createRecoveryState } from "./recovery-state.ts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { z } from "zod";

const SCHEMA = z.object({ draft: z.string() });

function memoryFile(initial?: string) {
  const writes: string[] = [];
  return {
    writes,
    read: () => writes.at(-1) ?? initial,
    write(text: string) {
      writes.push(text);
    }
  };
}

test("a staged state is recovered until it is cleared, and written only when it changes", () => {
  const file = memoryFile();
  const recovery = createRecoveryState({
    schema: SCHEMA,
    file
  });
  assert.equal(recovery.recover(), undefined);
  recovery.stage({ draft: "one" });
  recovery.stage({ draft: "one" });
  assert.equal(file.writes.length, 1);
  assert.deepEqual(recovery.recover(), { draft: "one" });
  recovery.clear();
  assert.equal(recovery.recover(), undefined);
  recovery.stage({ draft: "one" });
  assert.deepEqual(recovery.recover(), { draft: "one" });
});

test("a file that is not JSON or does not match the schema recovers nothing", () => {
  for (const text of ["{\"draft\":", "{\"draft\":1}", "null"]) {
    const recovery = createRecoveryState({
      schema: SCHEMA,
      file: memoryFile(text)
    });
    assert.equal(recovery.recover(), undefined, text);
  }
});

test("a state staged by a process that is then terminated is recovered", () => {
  const localAppData = mkdtempSync(path.join(tmpdir(), "recovery-"));
  const options = {
    appName: "app",
    environment: {
      localAppData
    }
  };
  const module = pathToFileURL(path.join(import.meta.dirname, "recovery-state.ts")).href;
  // SIGKILL is TerminateProcess: no exit handler runs, and Windows Error Reporting is not involved.
  const script = `
    import { createRecoveryState } from ${JSON.stringify(module)};
    createRecoveryState({ schema: undefined, ...${JSON.stringify(options)} }).stage({ draft: "kept" });
    process.kill(process.pid, "SIGKILL");
  `;
  try {
    const child = spawnSync(process.execPath, ["--input-type=module", "--eval", script], {
      cwd: import.meta.dirname,
      windowsHide: true
    });
    assert.notEqual(child.status, 0, "the child ended normally");
    const recovery = createRecoveryState({
      schema: SCHEMA,
      ...options
    });
    assert.deepEqual(recovery.recover(), { draft: "kept" }, String(child.stderr));
  } finally {
    rmSync(localAppData, {
      recursive: true,
      force: true
    });
  }
});
