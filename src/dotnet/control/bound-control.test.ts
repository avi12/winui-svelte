import { bindDotnetControl } from "#src/dotnet/control/bound-control.js";
import type { DotnetEventArguments } from "#src/dotnet/host/events.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function bind() {
  const calls: unknown[] = [];
  const raised: ((eventArguments: DotnetEventArguments) => void)[] = [];
  const binding = bindDotnetControl<{ id: number }>({
    setProperty({ property, value }) {
      calls.push([property, value]);
    },
    setElement({ property, child }) {
      calls.push([property, child]);
    },
    subscribe({ handler }) {
      raised.push(handler);
      return () => {
        calls.push("ended");
      };
    }
  });
  return {
    binding,
    calls,
    raised
  };
}

test("skips undefined and unchanged values, sends null and routes elements", () => {
  const { binding, calls } = bind();
  const child = { id: 1 };
  const properties = {
    Title: undefined,
    Header: null,
    Icon: child
  };
  binding.applyProperties(properties);
  binding.applyProperties(properties);
  assert.deepEqual(calls, [["Header", null], ["Icon", child]]);
});

test("subscribes once, calls the latest handler and ends the subscription", () => {
  const { binding, calls, raised } = bind();
  const received: string[] = [];
  function first() {
    received.push("first");
  }

  function second() {
    received.push("second");
  }

  binding.applyEvents({ Click: first });
  binding.applyEvents({ Click: second });
  raised[0]?.({});
  binding.dispose();
  assert.deepEqual([raised.length, received, calls], [1, ["second"], ["ended"]]);
});
