import type { DotnetHost } from "#src/dotnet/host/contract.js";
import { subscribeDotnetEvent } from "#src/dotnet/host/events.js";
import type { DotnetEventArguments } from "#src/dotnet/host/events.js";
import { runTeardown } from "#src/window/host/teardown.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const TOKEN = 7;

function subscribe() {
  const received: DotnetEventArguments[] = [];
  const ended: number[] = [];
  const raised: ((json: string) => void)[] = [];
  function subscribeHost(...[, , handler]: Parameters<DotnetHost["Subscribe"]>) {
    raised.push(handler);
    return TOKEN;
  }

  function unsubscribeHost(token: number) {
    ended.push(token);
  }

  const end = subscribeDotnetEvent({
    host: {
      Subscribe: subscribeHost,
      Unsubscribe: unsubscribeHost
    },
    control: "1",
    eventName: "Click",
    handler(eventArguments) {
      received.push(eventArguments);
    }
  });
  return {
    received,
    ended,
    raised,
    end
  };
}

test("hands the parsed arguments to the handler", () => {
  const { raised, received, end } = subscribe();
  raised[0]?.("{\"value\":2}");
  assert.deepEqual(received, [{ value: 2 }]);
  end();
});

test("unsubscribes once, whether ended by hand or by teardown", () => {
  const first = subscribe();
  first.end();
  first.end();
  const second = subscribe();
  runTeardown();
  second.end();
  assert.deepEqual([first.ended, second.ended], [[TOKEN], [TOKEN]]);
});
