import { noteDeclared, settleInstall } from "./install-wait.ts";
import { INSTALL_QUIET_MILLISECONDS } from "./install-settled.ts";
import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

// The server restarts for a change of the dependencies once the install that made it is whole.

const WRITE_AFTER_MILLISECONDS = 800;
const SLACK_MILLISECONDS = 600;

function appWith(dependencies: Record<string, string>) {
  const folder = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-install-wait-")));
  mkdirSync(path.join(folder, "node_modules"));
  const manifest = path.join(folder, "package.json");
  function declare(next: Record<string, string>) {
    writeFileSync(
      manifest, JSON.stringify({
      name: "app",
      dependencies: next
    })
    );
  }

  declare(dependencies);
  noteDeclared(folder);
  return {
    folder,
    declare
  };
}

test("a manifest that declares no new dependency settles once it has been quiet", async () => {
  const { folder, declare } = appWith({ zod: "1.0.0" });
  try {
    declare({ zod: "1.0.0" });
    const started = performance.now();
    assert.equal(await settleInstall(folder), true);
    const waited = performance.now() - started;
    assert.ok(waited >= INSTALL_QUIET_MILLISECONDS - SLACK_MILLISECONDS && waited < INSTALL_QUIET_MILLISECONDS + SLACK_MILLISECONDS * 3, `waited ${waited} ms`);
  } finally {
    await removeFolder(folder);
  }
});

test("a manifest that declares another version waits for the install's first write, and then for its end", async () => {
  const { folder, declare } = appWith({ zod: "1.0.0" });
  try {
    declare({ zod: "2.0.0" });
    const started = performance.now();
    const settled = settleInstall(folder);
    // The package manager is busy elsewhere for a while, then extracts
    await sleep(WRITE_AFTER_MILLISECONDS);
    mkdirSync(path.join(folder, "node_modules", "zod"));
    writeFileSync(path.join(folder, "node_modules", "zod", "index.js"), "export {};\n");
    assert.equal(await settled, true);
    const waited = performance.now() - started;
    assert.ok(waited >= WRITE_AFTER_MILLISECONDS + INSTALL_QUIET_MILLISECONDS - SLACK_MILLISECONDS, `waited only ${waited} ms`);
  } finally {
    await removeFolder(folder);
  }
});
