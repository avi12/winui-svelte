import type { WebView2Like } from "#src/messaging/web-view2/core.js";
import { createContext, runInContext } from "node:vm";
import { PAGE_SCRIPTS_KEY } from "#src/dev/page-scripts/protocol.js";

function unused(): never {
  throw new Error("not used by a page script");
}

function unsubscribe() {
  return () => undefined;
}

// A control whose page is a vm context: scripts run there, and a script that
// reports through the page script slot is read back as the host does.
/**
 * A WebView2 control for tests, whose page is a vm context.
 *
 * @returns The control and the scripts injected for the documents to come, by id.
 */
export function fakeControl() {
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

/**
 * What a built page script does in the page, in plain JavaScript: it reports `outcome` for `overlay`.
 *
 * @param options - The outcome, the parts rebuilt and the error to report.
 * @returns The script.
 */
export function scriptOf({ outcome, rebuilt, error }: {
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
