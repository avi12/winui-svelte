import type { WebView2Like } from "#src/messaging/web-view2/core.js";
import { callDevToolsMethod, onDevToolsEvent } from "#src/messaging/web-view2/protocol.js";
import { startWebView2 } from "#src/messaging/web-view2/requests/environment.js";
import { dispatchKey, dispatchMouseClick, TypeMode, typeText } from "#src/messaging/web-view2/requests/input.js";
import { keepWebView2Alive, ProcessFailureKind } from "#src/messaging/web-view2/requests/recovery.js";
import { subscribeRequests } from "#src/messaging/web-view2/requests/requests.js";
import {
  FAKE_STREAMS,
  fakeControl,
  fakeCore,
  resourceArguments,
  tick
} from "#src/messaging/web-view2/web-view2/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a respond that returns null lets the request through, a body holds it until written", async () => {
  const { control, handlers, responses } = fakeControl();
  await subscribeRequests({
    control,
    streams: FAKE_STREAMS,
    filters: [{ uri: "https://example.com/*" }],
    respond: request => request.uri.endsWith("/ads") ? null : {
      statusCode: 200,
      headers: {
        "Content-Type": "text/plain",
        "X-A": "b"
      },
      body: "hi"
    }
  });
  const passed = resourceArguments({ uri: "https://example.com/ads" });
  const held = resourceArguments({ uri: "https://example.com/page" });
  let isCompleted = false;
  held.getDeferral = () => ({
    complete() {
      isCompleted = true;
    }
  });
  for (const handler of handlers.resource) {
    handler(undefined, passed);
    handler(undefined, held);
  }

  assert.equal(passed.response, undefined);
  assert.equal(held.response, undefined);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(isCompleted, true);
  assert.deepEqual(responses, [{
    statusCode: 200,
    reasonPhrase: "OK",
    headers: "Content-Type: text/plain\r\nX-A: b"
  }]);
});

test("a protocol method is called with JSON parameters, parsed, and an error rejects with its text", async () => {
  const { control, protocolCalls } = fakeControl();
  const result = await callDevToolsMethod({
    control,
    method: "Runtime.evaluate",
    parameters: {
      expression: "1"
    }
  });
  assert.deepEqual(result, { method: "Runtime.evaluate" });
  assert.deepEqual(protocolCalls, [{
    method: "Runtime.evaluate",
    parameters: "{\"expression\":\"1\"}"
  }]);
  await assert.rejects(
    callDevToolsMethod({
      control,
      method: "Fails.method"
    }), /Fails\.method: no such method/
  );
});

test("a protocol event reaches the handler as parsed JSON until it is unsubscribed", async () => {
  const { control, handlers } = fakeControl();
  const seen: unknown[] = [];
  const off = await onDevToolsEvent({
    control,
    event: "Network.requestWillBeSent",
    handler: parameters => seen.push(parameters)
  });
  for (const handler of handlers.protocolEvent) {
    handler(undefined, { parameterObjectAsJson: "{\"id\":\"1\"}" });
  }

  assert.deepEqual(seen, [{ id: "1" }]);
  off();
  assert.equal(handlers.protocolEvent.size, 0);
});

test("keys, clicks and typed text are built as Input protocol calls", async () => {
  const { control, protocolCalls } = fakeControl();
  await dispatchKey({
    control,
    key: "a",
    type: "keyDown"
  });
  await dispatchKey({
    control,
    key: "a",
    type: "keyUp"
  });
  await dispatchMouseClick({
    control,
    x: 5,
    y: 6
  });
  assert.deepEqual(protocolCalls.map(call => [call.method, JSON.parse(call.parameters)]), [
    ["Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "a",
      modifiers: 0,
      text: "a"
    }],
    ["Input.dispatchKeyEvent", {
      type: "keyUp",
      key: "a",
      modifiers: 0
    }],
    ["Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: 5,
      y: 6,
      button: "left",
      clickCount: 1
    }],
    ["Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: 5,
      y: 6,
      button: "left",
      clickCount: 1
    }]
  ]);

  protocolCalls.length = 0;
  await typeText({
    control,
    text: "hi"
  });
  assert.equal(protocolCalls.length, 4);

  protocolCalls.length = 0;
  await typeText({
    control,
    text: "hello",
    mode: TypeMode.INSERT_AFTER_FIRST
  });
  assert.deepEqual(protocolCalls.map(call => call.method), [
    "Input.dispatchKeyEvent",
    "Input.dispatchKeyEvent",
    "Input.insertText"
  ]);
  assert.deepEqual(JSON.parse(protocolCalls[2]?.parameters ?? ""), { text: "ello" });
});

test("startWebView2 passes the environment and the controller options, and starts once", async () => {
  const { core } = fakeCore();
  const started: {
    environment: unknown;
    options: {
      profileName: string;
      isInPrivateModeEnabled: boolean;
    } | undefined;
  }[] = [];
  const control: WebView2Like = {
    coreWebView2: core,
    onCoreProcessFailed: () => () => undefined,
    ensureCoreWebView2Async(environment?: unknown, options?: {
      profileName: string;
      isInPrivateModeEnabled: boolean;
    }) {
      started.push({
        environment,
        options
      });
      return Promise.resolve();
    }
  };
  const first = await startWebView2({
    control,
    environment: core.environment,
    profileName: "home",
    isInPrivateMode: true
  });
  const second = await startWebView2({
    control,
    environment: core.environment
  });
  assert.equal(first, core);
  assert.equal(second, core);
  assert.equal(started.length, 1);
  assert.equal(started[0]?.environment, core.environment);
  assert.deepEqual(started[0]?.options, {
    profileName: "home",
    isInPrivateModeEnabled: true
  });
});

test("startWebView2 names both causes of 0x8007139F and lets a later call retry", async () => {
  const { core } = fakeCore();
  let attempts = 0;
  const control: WebView2Like = {
    coreWebView2: core,
    onCoreProcessFailed: () => () => undefined,
    ensureCoreWebView2Async() {
      attempts += 1;
      return attempts === 1 ? Promise.reject(new Error("HRESULT 0x8007139F")) : Promise.resolve();
    }
  };
  await assert.rejects(
    startWebView2({
      control,
      environment: core.environment
    }), /ordinary desktop session.*different environment options/
  );
  assert.equal(
    await startWebView2({
      control,
      environment: core.environment
    }), core
  );
});

function guarded(options: { maxCrashes?: number } = {}) {
  const first = fakeControl();
  const rebuilt: ReturnType<typeof fakeControl>[] = [];
  const log: string[] = [];
  const guard = keepWebView2Alive({
    control: first.control,
    ...options,
    setup(core) {
      log.push(core === first.core ? "setup first" : "setup next");
    },
    rebuild() {
      log.push("rebuild");
      const next = fakeControl();
      rebuilt.push(next);
      return Promise.resolve(next.control);
    },
    onRecovering: ({ kind }) => log.push(`recovering ${kind}`),
    onGaveUp: ({ reason }) => log.push(`gave up ${reason}`)
  });
  return {
    first,
    rebuilt,
    log,
    guard
  };
}

test("keepWebView2Alive sets up the first core, then rebuilds and sets up again when the browser exits", async () => {
  const { first, rebuilt, log } = guarded();
  await tick();
  first.fail(0);
  await tick();
  assert.deepEqual(log, ["setup first", `recovering ${ProcessFailureKind.BROWSER_EXITED}`, "rebuild", "setup next"]);
  assert.equal(first.handlers.processFailed.size, 0);
  assert.equal(rebuilt[0]?.handlers.processFailed.size, 1);
});

test("keepWebView2Alive reloads in place for any other failure", async () => {
  const { first, log } = guarded();
  await tick();
  first.fail(1);
  await tick();
  assert.deepEqual(first.calls, ["reload"]);
  assert.deepEqual(log, ["setup first", `recovering ${ProcessFailureKind.RENDER_EXITED}`]);
  first.fail(2);
  await tick();
  first.fail(6);
  await tick();
  assert.deepEqual(log.slice(2), [`recovering ${ProcessFailureKind.UNRESPONSIVE}`, `recovering ${ProcessFailureKind.OTHER}`]);
});

test("keepWebView2Alive gives up once on a streak and tries again on retry", async () => {
  const { first, log, guard } = guarded();
  await tick();
  for (let i = 0; i < 5; i++) {
    first.fail(1);
    await tick();
  }

  const gaveUp = log.filter(line => line.startsWith("gave up"));
  assert.equal(gaveUp.length, 1);
  assert.equal(first.calls.length, 3);
  await guard.retry();
  assert.deepEqual(log.slice(-3), [`recovering ${ProcessFailureKind.BROWSER_EXITED}`, "rebuild", "setup next"]);
});

test("keepWebView2Alive ignores a failure while a rebuild is running", async () => {
  const first = fakeControl();
  const gate = Promise.withResolvers<WebView2Like>();
  let rebuilds = 0;
  keepWebView2Alive({
    control: first.control,
    setup: () => undefined,
    rebuild() {
      rebuilds += 1;
      return gate.promise;
    }
  });
  await tick();
  first.fail(0);
  first.fail(0);
  await tick();
  assert.equal(rebuilds, 1);
  gate.resolve(fakeControl().control);
  await tick();
});

test("keepWebView2Alive stops listening when disposed, and gives up when a rebuild throws", async () => {
  const { first, log, guard } = guarded();
  await tick();
  guard.dispose();
  assert.equal(first.handlers.processFailed.size, 0);
  first.fail(0);
  await tick();
  assert.deepEqual(log, ["setup first"]);

  const failing = fakeControl();
  const reasons: string[] = [];
  keepWebView2Alive({
    control: failing.control,
    setup: () => undefined,
    rebuild: () => Promise.reject(new Error("no browser")),
    onGaveUp: ({ reason }) => reasons.push(reason)
  });
  await tick();
  failing.fail(0);
  await tick();
  assert.deepEqual(reasons, ["no browser"]);
});
