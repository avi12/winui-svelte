import { registerSvelte } from "#src/vite/runtime/loader.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// label, helpText and live write the automation properties they are named for.

registerSvelte();
const { noNativeHost } = await import("#src/accessibility/audit/testing/fake-host.js");
const { stubAttachedOwners } = await import("#src/components/runtime.svelte.js");
const { mountOnTree } = await import("#src/renderer/tree/document.js");
const { createTreeRenderer } = await import("#src/renderer/tree/tree.js");
const { flushSync, unmount } = await import("svelte");
const { default: Aliases } = await import("./AccessibilityAliases.fixture.svelte");

function automationWrites(props: { isBoth: boolean }) {
  const writes = new Map<string, unknown>();
  function record(property: string) {
    return (_control: object, value: unknown) => {
      writes.set(property, value);
    };
  }

  const restoreOwners = stubAttachedOwners({
    AutomationProperties: {
      AutomationProperties: {
        setName: record("name"),
        setHelpText: record("helpText"),
        setLiveSetting: record("live")
      },
      AutomationLiveSetting: {
        Off: 0,
        Polite: 1,
        Assertive: 2
      }
    }
  });
  const renderer = createTreeRenderer(noNativeHost);
  const mounted = mountOnTree({
    component: Aliases,
    props,
    renderer,
    target: renderer.createFragment()
  });
  flushSync();
  restoreOwners();
  void unmount(mounted);
  return Object.fromEntries(writes);
}

test("label, helpText and lowercase live set the automation properties", () => {
  assert.deepEqual(automationWrites({ isBoth: false }), {
    name: "Recent chats",
    helpText: "Opens the list",
    live: 1
  });
});

test("the automation prop wins over its short name", () => {
  assert.deepEqual(automationWrites({ isBoth: true }), {
    name: "Full name",
    helpText: "Full help",
    live: 2
  });
});
