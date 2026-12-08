import { ElementHas } from "./has.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

function fakeElement(parent: object | null) {
  const handlers = new Set<string>();
  let refreshes = 0;
  const control = { parent };
  const element = new ElementHas({
    control,
    native: {
      read: ({ control: target }) => ("parent" in target && typeof target.parent === "object" ? target.parent : null),
      subscribe(_target, event) {
        handlers.add(event);
        return () => handlers.delete(event);
      }
    },
    refresh() {
      refreshes++;
    }
  });
  return {
    control,
    element,
    handlers,
    refreshes: () => refreshes
  };
}

test("a source's state turns the owner's class on and off, and dispose takes it back", () => {
  const owner = fakeElement(null);
  const source = fakeElement(owner.control);
  const own = new Set(["wsh-owner-1"]);
  assert.deepEqual([...owner.element.classesWith(own)], ["wsh-owner-1"]);
  source.element.classesWith(new Set(["wsh-source-checked-1"]));
  assert.deepEqual(source.element.wanted(), ["checked"]);

  source.element.publish(new Set(["checked"]));
  assert.ok(owner.element.classesWith(own).has("wsh-on-1"));
  source.element.publish(new Set());
  assert.ok(!owner.element.classesWith(own).has("wsh-on-1"));
  source.element.publish(new Set(["checked"]));
  source.element.dispose();
  assert.ok(!owner.element.classesWith(own).has("wsh-on-1"));
  assert.equal(owner.refreshes(), 4);
  assert.equal(source.handlers.size, 0);
  owner.element.dispose();
});
