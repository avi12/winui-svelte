import { DEV_PAGE_SCRIPTS_ENV } from "#src/dev/workers/dev-entries.js";
import { onDevSwap, onDevSwapRolledBack } from "#src/dev/runtime/swap-report.js";
import type { DevSwapReport, DevSwapRollback } from "#src/dev/runtime/swap-report.js";
import type { WebView2Like } from "#src/messaging/web-view2/core.js";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";
import { attachPageScript } from "./host.ts";
import { PAGE_SCRIPTS_KEY } from "./protocol.ts";

const SETTLE_MILLISECONDS = 600;

function unused(): never {
  throw new Error("not used by a page script");
}

function unsubscribe() {
  return () => undefined;
}

// A control whose page is a vm context: scripts run there, and a script that
// reports through the page script slot is read back as the host does.
function fakeControl() {
  const page = createContext({});
  const injected = new Map<string, string>();
  let next = 0;
  const control: WebView2Like = {
    coreWebView2: {
      get cookieManager() {
        return unused();
      },
      get environment() {
        return unused();
      },
      browserProcessId: 0,
      settings: {
         areHostObjectsAllowed: false 
      },
      postWebMessageAsJson: unused,
      executeScriptAsync: code => Promise.resolve(JSON.stringify(runInContext(code, page) ?? null)),
      addScriptToExecuteOnDocumentCreatedAsync(code) {
        next += 1;
        injected.set(String(next), code);
        return Promise.resolve(String(next));
      },
      removeScriptToExecuteOnDocumentCreated: id => injected.delete(id),
      openDevToolsWindow: unused,
      reload: unused,
      addWebResourceRequestedFilter: unused,
      removeWebResourceRequestedFilter: unused,
      callDevToolsProtocolMethodAsync: unused,
      getDevToolsProtocolEventReceiver: unused,
      onWebResourceRequested: unsubscribe,
      onWebMessageReceived: unsubscribe,
      onNavigationStarting: unsubscribe,
      onDownloadStarting: unsubscribe,
      onPermissionRequested: unsubscribe
    },
    onCoreProcessFailed: unsubscribe,
    ensureCoreWebView2Async: () => Promise.resolve()
  };
  return {
    control,
    injected
  };
}

// What a built page script does in the page, in plain JavaScript
function scriptOf({ outcome, rebuilt, error }: {
  readonly outcome: string;
  readonly rebuilt: readonly string[];
  readonly error?: string;
}) {
  const result = JSON.stringify({
    name: "overlay",
    outcome,
    rebuilt,
    ...error !== undefined && {
       error 
    }
  });
  return `const slot = globalThis[Symbol.for(${JSON.stringify(PAGE_SCRIPTS_KEY)})] ??= { results: new Map() };\nslot.results.set("overlay", ${result});\n`;
}

test("a build injects the shipped code for the documents to come and runs it", async () => {
  const { control, injected } = fakeControl();
  const handle = await attachPageScript({
    webView: control,
    name: "overlay",
    code: scriptOf({
      outcome: "started",
      rebuilt: []
    }),
    log: () => undefined
  });
  assert.equal(injected.size, 1);
  handle.close();
  assert.equal(injected.size, 0);
});

test("a dev run swaps the page script on a change and reports it", async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-page-script-"));
  const file = path.join(folder, "overlay.js");
  writeFileSync(
    file, scriptOf({
    outcome: "started",
    rebuilt: []
  })
  );
  process.env[DEV_PAGE_SCRIPTS_ENV] = JSON.stringify({ overlay: file });
  const lines: string[] = [];
  const commits: DevSwapReport[] = [];
  const rollbacks: DevSwapRollback[] = [];
  const stopCommit = onDevSwap(report => commits.push(report));
  const stopRollback = onDevSwapRolledBack(rollback => rollbacks.push(rollback));
  const { control, injected } = fakeControl();
  const handle = await attachPageScript({
    webView: control,
    name: "overlay",
    code: "",
    log: line => lines.push(line)
  });

  writeFileSync(
    file, scriptOf({
    outcome: "swapped",
    rebuilt: ["store"]
  })
  );
  await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
  assert.equal(injected.size, 1);
  assert.deepEqual(commits[0]?.pageScripts?.map(({ rebuilt }) => rebuilt), [["store"]]);
  assert.match(lines.join("\n"), /page script overlay swapped, rebuilt store/u);

  writeFileSync(
    file, scriptOf({
    outcome: "rolled-back",
    rebuilt: [],
    error: "boom"
  })
  );
  await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
  assert.match(rollbacks[0]?.error.message ?? "", /page script overlay: boom/u);

  handle.close();
  stopCommit();
  stopRollback();
  delete process.env[DEV_PAGE_SCRIPTS_ENV];
  rmSync(folder, { recursive: true });
});

test("a script that does not parse is a rollback and never a drop", async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-page-script-"));
  const file = path.join(folder, "overlay.js");
  writeFileSync(file, "");
  process.env[DEV_PAGE_SCRIPTS_ENV] = JSON.stringify({ overlay: file });
  const rollbacks: DevSwapRollback[] = [];
  const stopRollback = onDevSwapRolledBack(rollback => rollbacks.push(rollback));
  const { control } = fakeControl();
  const handle = await attachPageScript({
    webView: control,
    name: "overlay",
    code: "",
    log: () => undefined
  });
  writeFileSync(file, "this is not ( javascript");
  await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
  assert.equal(rollbacks.length, 1);
  handle.close();
  stopRollback();
  delete process.env[DEV_PAGE_SCRIPTS_ENV];
  rmSync(folder, { recursive: true });
});
