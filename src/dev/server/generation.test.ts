import { startHostKernel } from "#src/dev/kernel/host-kernel.js";
import { ClientKind } from "#src/dev/kernel/protocol.js";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { MessageChannel } from "node:worker_threads";

const GENERATION = path.join(import.meta.dirname, "generation.ts");
const DYING = path.join(import.meta.dirname, "fixtures", "dying-generation.ts");
const FAILING = path.join(import.meta.dirname, "fixtures", "failing-replacement.ts");
const REPLACEMENTS = 5;
const SETTLE_MILLISECONDS = 600;

function appFolder() {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-generation-")));
  const manifest = {
    name: "generation-app",
    type: "module"
  };
  writeFileSync(path.join(root, "package.json"), JSON.stringify(manifest));
  writeFileSync(path.join(root, "a.ts"), "export const value = \"one\";\n");
  return root;
}

// A runner's side of one line: asks the server for a module as a runner does and counts every answer it gets
function runner(port: ReturnType<typeof newLine>["port2"]) {
  const answers = new Map<string, string[]>();
  let counter = 0;
  const waiting = new Map<string, () => void>();
  port.on("message", (message: { event?: string; data?: {
     id?: string;
     data?: {
     result?: { code?: string } 
  } 
  } }) => {
    const id = message.data?.id;
    const isAnswer = message.event === "vite:invoke" && id?.startsWith("response:") === true;
    if (!isAnswer || id === undefined) {
      return;
    }

    const key = id.slice("response:".length);
    answers.set(key, [...answers.get(key) ?? [], message.data?.data?.result?.code ?? ""]);
    waiting.get(key)?.();
  });
  return {
    answers,
    fetch(file: string) {
      counter += 1;
      const key = `r${counter}`;
      const answered = new Promise<void>(resolve => waiting.set(key, resolve));
      port.postMessage({
        type: "custom",
        event: "vite:invoke",
        data: {
          id: `send:${key}`,
          name: "fetchModule",
          data: [file, undefined, {}]
        }
      });
      return answered.then(() => answers.get(key)?.[0] ?? "");
    }
  };
}

function newLine() {
  return new MessageChannel();
}

function settle() {
  return new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
}

test("five replacements keep the runner's line, lose and duplicate no request or edit, and every old generation ends cleanly", async () => {
  const root = appFolder();
  const kernel = await startHostKernel({
    root,
    generationFile: GENERATION
  });
  const channel = newLine();
  kernel.addClient({
    port: channel.port1,
    environment: ClientKind.WINDOW
  });
  const client = runner(channel.port2);
  try {
    assert.match(await client.fetch("/a.ts"), /one/u);
    for (let i = 0; i < REPLACEMENTS; i++) {
      writeFileSync(path.join(root, "a.ts"), `export const value = "edit${i}";\n`);
      const replacing = kernel.requestServer(`test ${i}`);
      // A request sent during the replacement is answered once, by one of the two generations
      const during = client.fetch("/a.ts");
      await replacing;
      await during;
      await settle();
      assert.match(await client.fetch("/a.ts"), new RegExp(`edit${i}`, "u"));
    }

    assert.deepEqual(kernel.exitCodes, Array.from({ length: REPLACEMENTS }, () => 0));
    for (const answered of client.answers.values()) {
      assert.equal(answered.length, 1);
    }

    assert.equal(client.answers.size, 1 + REPLACEMENTS * 2);
  } finally {
    await kernel.close();
    channel.port2.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});

test("a generation that throws leaves the old one serving", async () => {
  const root = appFolder();
  const kernel = await startHostKernel({
    root,
    generationFile: FAILING
  });
  const channel = newLine();
  kernel.addClient({
    port: channel.port1,
    environment: ClientKind.WINDOW
  });
  const client = runner(channel.port2);
  try {
    await kernel.requestServer("test");
    assert.deepEqual(kernel.exitCodes, []);
    assert.match(await client.fetch("/a.ts"), /one/u);
  } finally {
    await kernel.close();
    channel.port2.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});

test("with the opt-out the server runs on the main thread, and is still replaced", async () => {
  const root = appFolder();
  const kernel = await startHostKernel({
    root,
    generationFile: GENERATION,
    isInThread: true
  });
  const channel = newLine();
  kernel.addClient({
    port: channel.port1,
    environment: ClientKind.WINDOW
  });
  const client = runner(channel.port2);
  try {
    assert.match(await client.fetch("/a.ts"), /one/u);
    await kernel.requestServer("test");
    assert.deepEqual(kernel.exitCodes, [0]);
    assert.match(await client.fetch("/a.ts"), /one/u);
  } finally {
    await kernel.close();
    channel.port2.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});

test("a generation that dies after it was ready is replaced, and a request meanwhile is answered", async () => {
  const root = appFolder();
  writeFileSync(path.join(root, "die"), "");
  const kernel = await startHostKernel({
    root,
    generationFile: DYING
  });
  const channel = newLine();
  kernel.addClient({
    port: channel.port1,
    environment: ClientKind.WINDOW
  });
  const client = runner(channel.port2);
  try {
    assert.match(await client.fetch("/a.ts"), /one/u);
    await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
    assert.match(await client.fetch("/a.ts"), /one/u);
  } finally {
    await kernel.close();
    channel.port2.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});
