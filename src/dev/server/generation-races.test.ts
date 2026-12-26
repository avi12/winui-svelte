import { startHostKernel } from "#src/dev/kernel/host-kernel.js";
import { ClientKind } from "#src/dev/kernel/protocol.js";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { MessageChannel } from "node:worker_threads";

const GENERATION = path.join(import.meta.dirname, "generation.ts");

function appFolder() {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-races-")));
  const manifest = {
    name: "races-app",
    type: "module"
  };
  writeFileSync(path.join(root, "package.json"), JSON.stringify(manifest));
  writeFileSync(path.join(root, "a.ts"), "export const value = \"one\";\n");
  return root;
}

test("requests during a replacement fold into exactly one more", async () => {
  const root = appFolder();
  const kernel = await startHostKernel({
    root,
    generationFile: GENERATION
  });
  const channel = new MessageChannel();
  kernel.addClient({
    port: channel.port1,
    environment: ClientKind.WINDOW
  });
  try {
    await Promise.all([kernel.requestServer("one"), kernel.requestServer("two"), kernel.requestServer("three")]);
    assert.deepEqual(kernel.exitCodes, [0, 0]);
  } finally {
    await kernel.close();
    channel.port2.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});

test("quitting during a replacement ends every generation and leaves none behind", async () => {
  const root = appFolder();
  const kernel = await startHostKernel({
    root,
    generationFile: GENERATION
  });
  const channel = new MessageChannel();
  kernel.addClient({
    port: channel.port1,
    environment: ClientKind.WINDOW
  });
  try {
    const replacing = kernel.requestServer("quit");
    await kernel.close();
    await replacing;
    assert.ok(kernel.exitCodes.every(code => code === 0), `exit codes ${kernel.exitCodes.join(",")}`);
  } finally {
    channel.port2.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});
