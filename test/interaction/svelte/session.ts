import type { ExampleProcess } from "#test/support/example-process.ts";
import type { Report } from "#test/support/example-process.ts";
import assert from "node:assert/strict";

const SETTLE_MILLISECONDS = 400;
export const TIMEOUT_MILLISECONDS = 300_000;

/** The questions the interaction tests put to the running example. */
export function interactionQueries(running: () => ExampleProcess) {
  async function stats() {
    return running().ask({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
  }

  // Svelte applies a change in a flush of its own on the UI thread: give it
  // a moment, then read.
  async function set({ name, value }: {
    name: string;
    value: string | number | boolean;
  }) {
    await running().ask({
      command: {
        cmd: "set",
        name,
        value
      },
      kind: "stats"
    });
    await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
    return stats();
  }

  function native(report: Report) {
    const found = report["native"];
    assert.ok(typeof found === "object" && found !== null && !Array.isArray(found));
    return found;
  }

  return {
    stats,
    set,
    native
  };
}
