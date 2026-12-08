import {
  addDocumentCreatedScript,
  type DownloadArguments,
  executeScript,
  type NavigationArguments,
  type PermissionArguments
} from "./core.ts";
import { deleteCookie, getCookies, setCookie } from "./requests/cookies.ts";
import { onDownloadStarting, onNavigationStarting, onPermissionRequested, PermissionState } from "./requests/policy.ts";
import { ResourceContext, subscribeRequests } from "./requests/requests.ts";
import { webView2Transport } from "./transport.ts";
import { defineMessaging } from "#src/messaging/messaging.js";
import { createPageTransport, type PageWebView } from "#src/messaging/page.js";
import type { ProtocolWithReturn } from "#src/messaging/protocol-map.js";
import {
  FAKE_STREAMS,
  fakeControl,
  fakeCore,
  resourceArguments,
  tick
} from "#src/messaging/web-view2/web-view2/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// The host side over a fake CoreWebView2, the page side over a fake
// window.chrome.webview, joined back to back.

interface PingProtocol {
  ping: ProtocolWithReturn<{ name: string }, string>;
}

function deliver({ handlers, source, value }: {
  handlers: ReturnType<typeof fakeCore>["handlers"];
  source: string;
  value: string;
}) {
  for (const handler of handlers.message) {
    handler(undefined, {
      source,
      webMessageAsJson: value
    });
  }
}

test("a frame sent before the browser is ready is posted, in order, once it is", async () => {
  const { control, posted, finish } = fakeControl({ isReady: false });
  const transport = webView2Transport({ control });
  transport.send({
    id: 1,
    type: "a"
  });
  transport.send({
    id: 2,
    type: "b"
  });
  await tick();
  assert.deepEqual(posted, []);
  finish();
  await tick();
  assert.deepEqual(posted.map(text => JSON.parse(text).id), [1, 2]);
  transport.send({
    id: 3,
    type: "c"
  });
  assert.equal(posted.length, 3);
});

test("host objects are switched off once the browser is ready", async () => {
  const { control, settings } = fakeControl();
  const transport = webView2Transport({ control });
  transport.listen({
    message() {},
    malformed() {},
    closed() {}
  });
  await tick();
  assert.equal(settings.areHostObjectsAllowed, false);
});

test("a page and the host answer each other through messaging", async () => {
  const { control, handlers, posted } = fakeControl();
  const host = defineMessaging<PingProtocol>({ transport: webView2Transport({ control }) });
  const pageListeners = new Set<(event: { data: unknown }) => void>();
  const page: PageWebView = {
    postMessage: message => deliver({
      handlers,
      source: "https://app.example/page",
      value: JSON.stringify(message)
    }),
    addEventListener: (_type, listener) => pageListeners.add(listener),
    removeEventListener: (_type, listener) => pageListeners.delete(listener)
  };
  const pageSide = defineMessaging<PingProtocol>({ transport: createPageTransport(page) });
  pageSide.onMessage("ping", message => `hello ${message.data.name}`);
  const answer = host.sendMessage("ping", { name: "page" });
  await tick();
  for (const text of posted.splice(0)) {
    for (const listener of pageListeners) {
      listener({ data: JSON.parse(text) });
    }
  }

  assert.equal(await answer, "hello page");
});

test("a message from an origin outside allowedOrigins is dropped and reported", async () => {
  const { control, handlers } = fakeControl();
  const transport = webView2Transport({
    control,
    allowedOrigins: ["https://app.example"]
  });
  const received: unknown[] = [];
  const rejected: string[] = [];
  transport.listen({
    message: value => received.push(value),
    malformed: reason => rejected.push(reason),
    closed() {}
  });
  await tick();
  deliver({
    handlers,
    source: "https://evil.example/x",
    value: "{\"id\":1,\"type\":\"a\"}"
  });
  deliver({
    handlers,
    source: "https://app.example/page?x=1",
    value: "{\"id\":2,\"type\":\"a\"}"
  });
  assert.equal(received.length, 1);
  assert.equal(rejected.length, 1);
  assert.match(rejected[0] ?? "", /allowed origin/);
});

test("a message that is not JSON is reported and never evaluated", async () => {
  const { control, handlers } = fakeControl();
  const transport = webView2Transport({ control });
  const rejected: string[] = [];
  transport.listen({
    message() {},
    malformed: reason => rejected.push(reason),
    closed() {}
  });
  await tick();
  deliver({
    handlers,
    source: "about:blank",
    value: "alert(1)"
  });
  assert.equal(rejected.length, 1);
});

test("dispose unsubscribes, drops the queue, closes the listener and stops sending", async () => {
  const { control, handlers, posted, finish } = fakeControl({ isReady: false });
  const transport = webView2Transport({ control });
  let isClosed = false;
  transport.listen({
    message() {},
    malformed() {},
    closed() {
      isClosed = true;
    }
  });
  transport.send({
    id: 1,
    type: "a"
  });
  transport.dispose();
  finish();
  await tick();
  assert.equal(isClosed, true);
  assert.deepEqual(posted, []);
  assert.equal(handlers.message.size, 0);
  transport.send({
    id: 2,
    type: "b"
  });
  assert.deepEqual(posted, []);
});

test("a browser that cannot start closes the link", async () => {
  const closed: string[] = [];
  const transport = webView2Transport({
    control: {
      coreWebView2: fakeCore().core,
      onCoreProcessFailed: () => () => undefined,
      ensureCoreWebView2Async: () => Promise.reject(new Error("0x8007139F"))
    }
  });
  transport.listen({
    message() {},
    malformed: reason => closed.push(reason),
    closed: () => closed.push("closed")
  });
  await tick();
  assert.deepEqual(closed, ["0x8007139F", "closed"]);
});

test("executeScript parses the page's JSON and rejects what is not", async () => {
  const { control } = fakeControl();
  assert.deepEqual(
    await executeScript({
      control,
      code: "1"
    }), { ran: "1" }
  );
  await assert.rejects(
    executeScript({
      control,
      code: "throws"
    })
  );
});

test("a document created script is removed by the function it resolves with", async () => {
  const { control, calls } = fakeControl();
  const remove = await addDocumentCreatedScript({
    control,
    code: "1"
  });
  remove();
  assert.deepEqual(calls, ["remove script-1"]);
});

test("cookies are set, read as plain data and deleted", async () => {
  const { control, cookies, calls } = fakeControl();
  await setCookie({
    control,
    cookie: {
      name: "session",
      value: "abc",
      domain: "example.com",
      sameSite: "strict",
      isSecure: true,
      expires: 4_000_000_000
    }
  });
  assert.equal(cookies[0]?.sameSite, 2);
  const [cookie] = await getCookies({
    control,
    uri: "https://example.com"
  });
  assert.equal(cookie?.name, "session");
  assert.equal(cookie?.sameSite, "strict");
  await deleteCookie({
    control,
    name: "session",
    domain: "example.com"
  });
  assert.deepEqual(calls, ["delete session"]);
});

test("a permission request is answered with the state decide returns", async () => {
  const { control, handlers } = fakeControl();
  const stop = await onPermissionRequested({
    control,
    decide: request => request.kind === "camera" ? PermissionState.DENY : PermissionState.ALLOW
  });
  const args: PermissionArguments = {
    uri: "https://app.example",
    permissionKind: 2,
    isUserInitiated: true,
    state: 0,
    handled: false,
    savesInProfile: false
  };
  for (const handler of handlers.permission) {
    handler(undefined, args);
  }

  assert.equal(args.state, 2);
  assert.equal(args.handled, true);
  stop();
  assert.equal(handlers.permission.size, 0);
});

test("a download is handled with the path chosen, or cancelled", async () => {
  const { control, handlers } = fakeControl();
  await onDownloadStarting({
    control,
    pathFor: ({ uri }) => uri.endsWith(".exe") ? null : "C:\\Downloads\\file.bin"
  });
  const allowed: DownloadArguments = {
    downloadOperation: {
      uri: "https://x/a.bin"
    },
    cancel: false,
    handled: false,
    resultFilePath: ""
  };
  const refused: DownloadArguments = {
    downloadOperation: {
      uri: "https://x/a.exe"
    },
    cancel: false,
    handled: false,
    resultFilePath: ""
  };
  for (const handler of handlers.download) {
    handler(undefined, allowed);
    handler(undefined, refused);
  }

  assert.equal(allowed.handled, true);
  assert.equal(allowed.resultFilePath, "C:\\Downloads\\file.bin");
  assert.equal(refused.cancel, true);
});

test("a navigation isAllowed refuses is cancelled", async () => {
  const { control, handlers } = fakeControl();
  await onNavigationStarting({
    control,
    isAllowed: ({ uri }) => uri.startsWith("https://app.example")
  });
  const inside: NavigationArguments = {
    uri: "https://app.example/x",
    isUserInitiated: true,
    cancel: false
  };
  const outside: NavigationArguments = {
    uri: "https://other.example",
    isUserInitiated: true,
    cancel: false
  };
  for (const handler of handlers.navigation) {
    handler(undefined, inside);
    handler(undefined, outside);
  }

  assert.equal(inside.cancel, false);
  assert.equal(outside.cancel, true);
});

test("a handler adds the filter once, answers the matches with an empty 204 and removes both", async () => {
  const { control, handlers, calls, responses } = fakeControl();
  const unblock = await subscribeRequests({
    control,
    filters: [{
      uri: "https://accounts.example/Rotate*",
      context: ResourceContext.FETCH
    }],
    respond: () => ({ statusCode: 204 }),
    streams: FAKE_STREAMS
  });
  assert.deepEqual(calls, ["add https://accounts.example/Rotate* 8"]);

  const matching = resourceArguments({
    uri: "https://accounts.example/RotateCookies?x=1",
    resourceContext: 8
  });
  const otherContext = resourceArguments({
    uri: "https://accounts.example/RotateCookies",
    resourceContext: 1
  });
  const otherUri = resourceArguments({
    uri: "https://accounts.example/other",
    resourceContext: 8
  });
  for (const handler of handlers.resource) {
    handler(undefined, matching);
    handler(undefined, otherContext);
    handler(undefined, otherUri);
  }

  assert.deepEqual(responses, [{
    statusCode: 204,
    reasonPhrase: "No Content",
    headers: ""
  }]);
  assert.notEqual(matching.response, undefined);
  assert.equal(otherContext.response, undefined);
  assert.equal(otherUri.response, undefined);
  unblock();
  assert.equal(handlers.resource.size, 0);
  assert.deepEqual(calls.slice(1), ["remove https://accounts.example/Rotate* 8"]);
});
