import type {
  CookieLike,
  CoreWebView2Like,
  DownloadArguments,
  NavigationArguments,
  PermissionArguments,
  ProcessFailedArguments,
  WebMessageArguments,
  WebResourceRequestedArguments,
  WebView2Like
} from "#src/messaging/web-view2/core.js";
import type { BodyStreams } from "#src/messaging/web-view2/requests/requests.js";

function fakeCookie(name: string) {
  const cookie: CookieLike = {
    name,
    domain: "example.com",
    path: "/",
    isSession: true,
    value: "",
    expires: -1,
    isHttpOnly: false,
    isSecure: false,
    sameSite: 1
  };
  return cookie;
}

/**
 *
 */
export function fakeCore() {
  const posted: string[] = [];
  const handlers = {
    message: new Set<(sender: unknown, args: WebMessageArguments) => void>(),
    navigation: new Set<(sender: unknown, args: NavigationArguments) => void>(),
    download: new Set<(sender: unknown, args: DownloadArguments) => void>(),
    permission: new Set<(sender: unknown, args: PermissionArguments) => void>(),
    processFailed: new Set<(sender: unknown, args: ProcessFailedArguments) => void>(),
    resource: new Set<(sender: unknown, args: WebResourceRequestedArguments) => void>(),
    protocolEvent: new Set<(sender: unknown, args: {
      parameterObjectAsJson: string;
    }) => void>()
  };
  const protocolCalls: {
    method: string;
    parameters: string;
  }[] = [];
  const responses: {
    statusCode: number;
    reasonPhrase: string;
    headers: string;
  }[] = [];
  const cookies: CookieLike[] = [];
  const calls: string[] = [];
  const settings = { areHostObjectsAllowed: true };
  const core: CoreWebView2Like = {
    settings,
    cookieManager: {
      getCookiesAsync: () => Promise.resolve({ toArray: () => cookies }),
      createCookie: name => fakeCookie(name),
      addOrUpdateCookie: cookie => cookies.push(cookie),
      deleteCookiesWithDomainAndPath: name => calls.push(`delete ${name}`),
      deleteAllCookies: () => calls.push("delete all")
    },
    postWebMessageAsJson: text => posted.push(text),
    executeScriptAsync: code => Promise.resolve(code === "throws" ? "not json{" : JSON.stringify({ ran: code })),
    addScriptToExecuteOnDocumentCreatedAsync: () => Promise.resolve("script-1"),
    removeScriptToExecuteOnDocumentCreated: id => calls.push(`remove ${id}`),
    openDevToolsWindow: () => calls.push("devtools"),
    reload: () => calls.push("reload"),
    browserProcessId: 1,
    environment: {
      userDataFolder: "folder",
      createCoreWebView2ControllerOptions: () => ({
        profileName: "",
        isInPrivateModeEnabled: false
      }),
      createWebResourceResponse(_content, statusCode, reasonPhrase, headers) {
        const response = {
          statusCode,
          reasonPhrase,
          headers
        };
        responses.push(response);
        return response;
      }
    },
    addWebResourceRequestedFilter: (uri, context) => calls.push(`add ${uri} ${context}`),
    removeWebResourceRequestedFilter: (uri, context) => calls.push(`remove ${uri} ${context}`),
    callDevToolsProtocolMethodAsync(method, parameters) {
      protocolCalls.push({
        method,
        parameters
      });
      return method === "Fails.method" ? Promise.reject(new Error("no such method")) : Promise.resolve(JSON.stringify({ method }));
    },
    getDevToolsProtocolEventReceiver: () => ({
      onDevToolsProtocolEventReceived(callback) {
        handlers.protocolEvent.add(callback);
        return () => handlers.protocolEvent.delete(callback);
      }
    }),
    onWebResourceRequested(callback) {
      handlers.resource.add(callback);
      return () => handlers.resource.delete(callback);
    },
    onWebMessageReceived(callback) {
      handlers.message.add(callback);
      return () => handlers.message.delete(callback);
    },
    onNavigationStarting(callback) {
      handlers.navigation.add(callback);
      return () => handlers.navigation.delete(callback);
    },
    onDownloadStarting(callback) {
      handlers.download.add(callback);
      return () => handlers.download.delete(callback);
    },
    onPermissionRequested(callback) {
      handlers.permission.add(callback);
      return () => handlers.permission.delete(callback);
    }
  };
  return {
    core,
    posted,
    handlers,
    cookies,
    calls,
    settings,
    protocolCalls,
    responses
  };
}

/**
 *
 */
export function fakeControl({ isReady = true } = {}) {
  const fake = fakeCore();
  const gate = Promise.withResolvers<void>();
  if (isReady) {
    gate.resolve();
  }

  const control: WebView2Like = {
    coreWebView2: fake.core,
    ensureCoreWebView2Async: () => gate.promise,
    onCoreProcessFailed(callback) {
      fake.handlers.processFailed.add(callback);
      return () => fake.handlers.processFailed.delete(callback);
    }
  };
  return {
    ...fake,
    control,
    finish: gate.resolve,
    fail(processFailedKind: number) {
      for (const handler of fake.handlers.processFailed) {
        handler(undefined, { processFailedKind });
      }
    }
  };
}

/**
 *
 */
export function tick() {
  return new Promise<void>(resolve => setImmediate(resolve));
}

export const FAKE_STREAMS: BodyStreams = {
  empty: () => "empty",
  of: () => Promise.resolve("bytes")
};

/**
 *
 */
export function resourceArguments({ uri, resourceContext = 0 }: {
  uri: string;
  resourceContext?: number;
}) {
  const args: WebResourceRequestedArguments = {
    request: {
      uri,
      method: "GET"
    },
    resourceContext,
    response: undefined,
    getDeferral: () => ({ complete: () => undefined })
  };
  return args;
}
