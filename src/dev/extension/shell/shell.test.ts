import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { DevExtensionMessage } from "#src/dev/extension/protocol.js";
import { callExtensionApi, onExtensionEvent, runExtensionModules } from "#src/dev/extension/runner/index.js";
import { defineExtensionShell } from "./shell.ts";
import { FILE_REIMPORT_SKIP } from "#test/support/node-only.ts";

type Listener = (message: unknown, sender: unknown, respond: (response?: unknown) => void) => boolean | undefined;

// Two fake extension contexts that deliver messages to each other, as
// chrome.runtime.sendMessage does between the worker and an offscreen page
function fakeChrome({ folder, isDocumentOpen = false }: { readonly folder: string; readonly isDocumentOpen?: boolean }) {
  let isCreating = false;
  let isCreated = isDocumentOpen;
  const workerListeners: Listener[] = [];
  const pageListeners: Listener[] = [];
  const calls = {
     offscreen: 0,
     injected: [] as string[],
     registered: [] as string[],
     tabQueries: 0 
  };
  const deliver = (listeners: Listener[], message: unknown) => new Promise<unknown>((resolve, reject) => {
    if (listeners.length === 0) {
      reject(new Error("Receiving end does not exist."));
      return;
    }

    for (const listener of listeners) {
      if (listener(message, {}, resolve) === true) {
        return;
      }
    }

    resolve(undefined);
  });
  const eventListeners: ((...args: unknown[]) => void)[] = [];
  const runtimeOf = (own: Listener[], other: Listener[]) => ({
    getURL: (file: string) => pathToFileURL(path.join(folder, file)).href,
    sendMessage: (message: unknown) => deliver(other, message),
    getContexts: () => Promise.resolve(isCreated ? [{}] : []),
    onMessage: {
       addListener: (listener: Listener) => own.push(listener) 
    }
  });
  return {
    calls,
    eventListeners,
    worker: {
      runtime: runtimeOf(workerListeners, pageListeners),
      offscreen: {
        async createDocument() {
          calls.offscreen += 1;

          if (isCreating || isCreated) {
            throw new Error("Only a single offscreen document may be created.");
          }

          isCreating = true;
          await new Promise(resolve => setTimeout(resolve, 20));
          isCreated = true;
          isCreating = false;
        }
      },
      scripting: {
        executeScript({ files }: { files: string[] }) {
          calls.injected.push(...files);
          return Promise.resolve([]);
        },
        registerContentScripts(scripts: { id: string }[]) {
          calls.registered.push(...scripts.map(script => script.id));
          return Promise.resolve();
        },
        unregisterContentScripts: () => Promise.resolve()
      },
      tabs: {
        query() {
          calls.tabQueries += 1;
          return Promise.resolve([{ id: 7 }]);
        },
        onUpdated: {
           addListener: (listener: (...args: unknown[]) => void) => eventListeners.push(listener) 
        }
      }
    },
    page: {
       runtime: runtimeOf(pageListeners, workerListeners) 
    }
  };
}

// Node has no window events; the runner page's global is an EventTarget here
const pageEvents = new EventTarget();
for (const method of ["addEventListener", "removeEventListener", "dispatchEvent"] as const) {
  Object.defineProperty(globalThis, method, {
    value: pageEvents[method].bind(pageEvents),
    configurable: true
  });
}

function setChrome(value: unknown) {
  Object.defineProperty(globalThis, "chrome", {
    value,
    configurable: true,
    writable: true
  });
}

test("a swap re-imports the changed module with its handover, injects content scripts and forwards events", { skip: FILE_REIMPORT_SKIP }, async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-shell-"));
  writeFileSync(path.join(folder, "package.json"), "{\"type\":\"module\"}");
  writeFileSync(
    path.join(folder, "logic.js"), `
    import { definePageScript } from ${JSON.stringify(pathToFileURL(path.resolve("src/dev/page-scripts/page.ts")).href)};
    definePageScript({ name: "logic", start({ part }) {
      const box = part("box", { isValid: value => typeof value === "object", create: () => ({ version: "one" }) });
      globalThis.logicSeen = box.version + ":1";
      return { stop() {} };
    } });`
  );
  const fake = fakeChrome({ folder });
  setChrome(fake.page);
  await runExtensionModules({
 modules: [{
     name: "logic",
     file: "logic.js" 
  }] 
});
  assert.equal(Object.getOwnPropertyDescriptor(globalThis, "logicSeen")?.value, "one:1");

  setChrome(fake.worker);
  const shell = defineExtensionShell({
    runnerPage: "runner.html",
    forward: ["tabs.onUpdated"],
    expose: ["tabs.query"],
    contentScripts: [{
       file: "content.js",
       matches: ["https://*/*"] 
    }]
  });
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(fake.calls.offscreen, 1);

  writeFileSync(path.join(folder, "logic.js"), (await import("node:fs")).readFileSync(path.join(folder, "logic.js"), "utf8").replace(":1", ":2"));
  const result = await shell.handleHostMessage({
     type: DevExtensionMessage.SWAP,
     files: ["logic.js", "content.js"] 
  });
  assert.equal(Object.getOwnPropertyDescriptor(globalThis, "logicSeen")?.value, "one:2");
  assert.deepEqual(result?.contentScripts, [{
     file: "content.js",
     tabs: 1 
  }]);
  assert.deepEqual(fake.calls.injected, ["content.js"]);
  assert.equal(await shell.handleHostMessage({ type: "other" }), undefined);

  const seen: unknown[] = [];
  const off = onExtensionEvent({
     event: "tabs.onUpdated",
     listener: (...args) => seen.push(args) 
  });
  fake.eventListeners[0]?.(5, { status: "complete" });
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.deepEqual(seen, [[5, { status: "complete" }]]);
  off();

  setChrome(fake.page);
  assert.deepEqual(
    await callExtensionApi({
     path: "tabs.query",
     args: [{}] 
  }), [{ id: 7 }]
  );
  await assert.rejects(callExtensionApi({ path: "tabs.remove" }), /not in the shell's expose list/u);

  setChrome(undefined);
  rmSync(folder, { recursive: true });
});

test("a module that throws on import is reported rolled back and the earlier version keeps running", async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-shell-"));
  writeFileSync(path.join(folder, "package.json"), "{\"type\":\"module\"}");
  writeFileSync(path.join(folder, "broken.js"), "throw new Error('syntax went wrong');");
  const fake = fakeChrome({ folder });
  setChrome(fake.page);
  await runExtensionModules({
 modules: [{
     name: "broken",
     file: "broken.js" 
  }] 
});
  setChrome(fake.worker);
  const shell = defineExtensionShell({ runnerPage: "runner.html" });
  await new Promise(resolve => setTimeout(resolve, 150));
  const result = await shell.handleHostMessage({
     type: DevExtensionMessage.SWAP,
     files: ["broken.js"] 
  });
  assert.equal(result?.modules.length, 1);
  assert.match(JSON.stringify(result?.modules), /rolled-back.*syntax went wrong/u);
  setChrome(undefined);
  rmSync(folder, { recursive: true });
});

const LOGIC_WITH_EVENT = `
  import { definePageScript } from ${JSON.stringify(pathToFileURL(path.resolve("src/dev/page-scripts/page.ts")).href)};
  import { onExtensionEvent } from ${JSON.stringify(pathToFileURL(path.resolve("src/dev/extension/runner/index.ts")).href)};
  definePageScript({ name: "logic", start() {
    globalThis.logicEventsSeen = [];
    return { stop: onExtensionEvent({ event: "tabs.onUpdated", listener: (...args) => globalThis.logicEventsSeen.push(args[0]) }) };
  } });`;

function seenEvents() {
  return Object.getOwnPropertyDescriptor(globalThis, "logicEventsSeen")?.value;
}

test("the runner document is created once, and events forwarded before its modules run are held then replayed in order", async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-gate-"));
  writeFileSync(path.join(folder, "package.json"), "{\"type\":\"module\"}");
  writeFileSync(path.join(folder, "logic.js"), LOGIC_WITH_EVENT);
  const fake = fakeChrome({ folder });
  setChrome(fake.worker);
  defineExtensionShell({
     runnerPage: "runner.html",
     forward: ["tabs.onUpdated"] 
  });
  // Events arrive while the document is still being created and has no modules
  fake.eventListeners[0]?.(1);
  fake.eventListeners[0]?.(2);
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(fake.calls.offscreen, 1);
  assert.equal(seenEvents(), undefined);

  setChrome(fake.page);
  await runExtensionModules({
 modules: [{
     name: "logic",
     file: "logic.js" 
  }] 
});
  fake.eventListeners[0]?.(3);
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.deepEqual(seenEvents(), [1, 2, 3]);
  assert.equal(fake.calls.offscreen, 1);
  setChrome(undefined);
  rmSync(folder, { recursive: true });
});

test("a service worker that restarts beside a runner that is already running handshakes and creates nothing", async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-gate-"));
  writeFileSync(path.join(folder, "package.json"), "{\"type\":\"module\"}");
  writeFileSync(path.join(folder, "logic.js"), LOGIC_WITH_EVENT);
  const fake = fakeChrome({
     folder,
     isDocumentOpen: true 
  });
  setChrome(fake.page);
  await runExtensionModules({
 modules: [{
     name: "logic",
     file: "logic.js" 
  }] 
});
  setChrome(fake.worker);
  defineExtensionShell({
     runnerPage: "runner.html",
     forward: ["tabs.onUpdated"] 
  });
  fake.eventListeners[0]?.(9);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.deepEqual(seenEvents(), [9]);
  assert.equal(fake.calls.offscreen, 0);
  setChrome(undefined);
  rmSync(folder, { recursive: true });
});
