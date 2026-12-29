import { ClientKind } from "./protocol.ts";
import type { ClientHandoff } from "./protocol.ts";
import { createSwitchboard } from "./switchboard.ts";
import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import type { MessagePort } from "node:worker_threads";
import { MessageChannel } from "node:worker_threads";

const SETTLE_MILLISECONDS = 30;
const RESEND_MILLISECONDS = 40;

function settle() {
  return new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
}

function request(id: string) {
  return {
    type: "custom",
    event: "vite:invoke",
    data: {
      id: `send:${id}`,
      name: "fetchModule",
      data: [id]
    }
  };
}

function response({ id, generation }: {
  readonly id: string;
  readonly generation: string;
}) {
  return {
    type: "custom",
    event: "vite:invoke",
    data: {
      id: `response:${id}`,
      name: "fetchModule",
      data: {
         result: `${generation}:${id}` 
      }
    }
  };
}

// A generation that answers each request on a line, unless told to hold its answers
function fakeGeneration({ name, isHolding }: {
  readonly name: string;
  readonly isHolding: boolean;
}) {
  const received: string[] = [];
  const lines: ClientHandoff[] = [];
  const held: (() => void)[] = [];
  return {
    received,
    lines,
    held,
    backend: {
      attach(client: ClientHandoff) {
        lines.push(client);
        client.port.on("message", (message: { data: { id: string } }) => {
          const id = message.data.id.slice("send:".length);
          received.push(id);
          const answer = () => client.port.postMessage(
                                 response({
            id,
            generation: name
          })
                               );
          if (isHolding) {
            held.push(answer);
            return;
          }

          answer();
        });
      }
    }
  };
}

function results(port: MessagePort) {
  const seen: string[] = [];
  port.on("message", (message: { data: {
     id: string;
     data: { result: string } 
  } }) => {
    seen.push(message.data.data.result);
  });
  return seen;
}

test("a request the old generation never answered is sent once to the new one and answered once", async () => {
  const board = createSwitchboard();
  const channel = new MessageChannel();
  const old = fakeGeneration({
    name: "old",
    isHolding: true
  });
  board.switchTo(old.backend);
  board.addClient({
    port: channel.port1,
    environment: ClientKind.WINDOW
  });
  const seen = results(channel.port2);
  channel.port2.postMessage(request("a"));
  channel.port2.postMessage(request("b"));
  await settle();
  assert.deepEqual(old.received, ["a", "b"]);
  // b is answered before the switch, a is not
  old.held[1]?.();
  await settle();

  const fresh = fakeGeneration({
    name: "new",
    isHolding: false
  });
  board.switchTo(fresh.backend);
  await settle();
  // The old generation answers late: dropped
  old.held[0]?.();
  await settle();
  assert.deepEqual(fresh.received, ["a"]);
  assert.deepEqual(seen.toSorted(), ["new:a", "old:b"]);

  board.close();
  channel.port2.close();
});

test("a message sent after the switch reaches the new generation only, and none is lost between", async () => {
  const board = createSwitchboard();
  const channel = new MessageChannel();
  const old = fakeGeneration({
    name: "old",
    isHolding: false
  });
  const fresh = fakeGeneration({
    name: "new",
    isHolding: false
  });
  board.switchTo(old.backend);
  board.addClient({
    port: channel.port1,
    environment: ClientKind.WORKER
  });
  const seen = results(channel.port2);
  channel.port2.postMessage(request("one"));
  await settle();
  board.switchTo(fresh.backend);
  channel.port2.postMessage(request("two"));
  channel.port2.postMessage(request("three"));
  await settle();
  assert.deepEqual(old.received, ["one"]);
  assert.deepEqual(fresh.received, ["two", "three"]);
  assert.deepEqual(seen, ["old:one", "new:two", "new:three"]);

  board.close();
  channel.port2.close();
});

test("the old generation's line is closed at a switch", async () => {
  const board = createSwitchboard();
  const channel = new MessageChannel();
  const old = fakeGeneration({
    name: "old",
    isHolding: false
  });
  board.switchTo(old.backend);
  board.addClient({
    port: channel.port1,
    environment: ClientKind.WINDOW
  });
  const [first] = old.lines;
  assert.ok(first);
  const closed = once(first.port, "close");
  board.switchTo(
    fakeGeneration({
    name: "new",
    isHolding: false
  }).backend
  );
  await closed;

  board.close();
  channel.port2.close();
});

test("a client added once a generation serves is attached at once, and one that closes is forgotten", async () => {
  const board = createSwitchboard();
  const generation = fakeGeneration({
    name: "gen",
    isHolding: false
  });
  board.switchTo(generation.backend);
  const link = board.openLink(ClientKind.WORKER);
  const seen = results(link);
  assert.equal(generation.lines.length, 1);
  assert.equal(generation.lines[0]?.environment, ClientKind.WORKER);
  link.postMessage(request("x"));
  await settle();
  assert.deepEqual(seen, ["gen:x"]);
  assert.equal(board.count(), 1);
  link.close();
  await settle();
  assert.equal(board.count(), 0);
  board.close();
});

test("a request that has had no answer for the limit is sent again, and the answer to either is taken once", async () => {
  const said: string[] = [];
  const board = createSwitchboard({
    say: line => said.push(line),
    resendMilliseconds: RESEND_MILLISECONDS
  });
  const dropper = fakeGeneration({
    name: "dropper",
    isHolding: true
  });
  board.switchTo(dropper.backend);
  const channel = new MessageChannel();
  board.addClient({
    port: channel.port1,
    environment: ClientKind.WINDOW
  });
  const answers: unknown[] = [];
  channel.port2.on("message", message => answers.push(message));
  channel.port2.postMessage(request("a"));
  await new Promise(resolve => setTimeout(resolve, RESEND_MILLISECONDS * 2));
  assert.ok(said.length >= 1, said.join("\n"));
  assert.match(said[0] ?? "", /its request a in/u);
  // The generation got the request twice, and its two answers reach the runner as one
  assert.deepEqual(dropper.received.slice(0, 2), ["a", "a"]);
  for (const answer of dropper.held) {
    answer();
  }

  await settle();
  assert.equal(answers.length, 1);
  board.close();
  channel.port2.close();
});
