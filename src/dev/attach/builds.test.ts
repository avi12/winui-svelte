import { defineConfig } from "#src/config/define-config.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { startBuilds } from "./builds.ts";

test("a task build runs until the dev run stops it, and a failing one leaves the others running", async () => {
  const events: string[] = [];
  const config = defineConfig({
    dev: {
      builds: [
        {
          name: "pipeline",
          async run({ signal, log }) {
            events.push("started");
            log("watching");
            await new Promise(resolve => signal.addEventListener("abort", resolve));
            events.push("aborted");
          }
        },
        {
          name: "broken",
          run: () => Promise.reject(new Error("no such tool"))
        }
      ]
    }
  });
  const stop = await startBuilds({
    root: import.meta.dirname,
    builds: config.dev?.builds ?? []
  });
  assert.deepEqual(events, ["started"]);
  await stop();
  assert.deepEqual(events, ["started", "aborted"]);
});

test("a build that is neither a Vite config nor a task is not a valid config", () => {
  assert.throws(() => defineConfig({
    dev: {
      // @ts-expect-error: a build names `vite` or `run`
      builds: [{ name: "nothing" }]
    }
  }));
});
