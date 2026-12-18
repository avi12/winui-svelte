import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { DevExtensionMessage } from "#src/dev/extension/protocol.js";
import { callExtensionApi, onExtensionEvent, runExtensionModules } from "#src/dev/extension/runner/index.js";
import { defineExtensionShell } from "./shell.ts";

type Listener = (message: unknown, sender: unknown, respond: (response?: unknown) => void) => boolean | undefined;

// Two fake extension contexts that deliver messages to each other, as
// chrome.runtime.sendMessage does between the worker and an offscreen page
function fakeChrome({ folder }: { readonly folder: string }) {
  const workerListeners: Listener[] = [];
  const pageListeners: Listener[] = [];
  const calls = {
     offscreen: 0,
     injected: [] as string[],
     registered: [] as string[],
     tabQueries: 0 
  };
  const deliver = (listeners: Listener[], message: unknown) => new Promise<unknown>(resolve => {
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
    getContexts: () => Promise.resolve(calls.offscreen === 0 ? [] : [{}]),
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
        createDocument() {
          calls.offscreen += 1;
          return Promise.resolve();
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

test("a swap re-imports the changed module with its handover, injects content scripts and forwards events", async () => {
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
  await new Promise(resolve => setTimeout(resolve, 20));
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
  await new Promise(resolve => setTimeout(resolve, 20));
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
  await new Promise(resolve => setTimeout(resolve, 20));
  const result = await shell.handleHostMessage({
     type: DevExtensionMessage.SWAP,
     files: ["broken.js"] 
  });
  assert.equal(result?.modules.length, 1);
  assert.match(JSON.stringify(result?.modules), /rolled-back.*syntax went wrong/u);
  setChrome(undefined);
  rmSync(folder, { recursive: true });
});
