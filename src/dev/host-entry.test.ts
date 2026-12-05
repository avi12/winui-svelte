import { reportHostEntryEdits } from "./host-entry.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";

test("an edit of the host's entry is reported as pending, another file is not", () => {
  const entry = path.resolve("host.ts");
  const added: string[] = [];
  const listeners: ((file: string) => void)[] = [];
  const lines: string[] = [];
  reportHostEntryEdits({
    entry,
    watcher: {
      add: file => added.push(file),
      on: (_event, listener) => listeners.push(listener)
    },
    report: line => lines.push(line)
  });
  for (const listener of listeners) {
    listener(path.resolve("App.svelte"));
    listener(entry);
  }

  assert.deepEqual(added, [entry]);
  assert.equal(lines.length, 1);
  assert.match(lines.join(""), /host\.ts: pending/u);
});
