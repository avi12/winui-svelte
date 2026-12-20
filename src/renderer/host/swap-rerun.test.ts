import "#src/state/test-support/svelte-runes.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { z } from "zod";

// A real dev server and module runner: an attachment made by a module's
// function at mount is made again, by the new code, when that module swaps.

const { flushSync } = await import("svelte");
// What a compiled `{@attach}` calls, so the test runs the real thing.
const SVELTE_INTERNALS = "svelte/internal/client";
// Svelte's own export names; `effect_root` is snake_case.
const ATTACH = "attach";
const EFFECT_ROOT = "effect_root";
const internals = z.record(z.string(), z.unknown()).parse(await import(SVELTE_INTERNALS));
const attach = z.custom<(node: object, getAttachment: () => (node: object) => unknown) => void>(value => typeof value === "function").parse(internals[ATTACH]);
const effectRoot = z.custom<(run: () => void) => () => void>(value => typeof value === "function").parse(internals[EFFECT_ROOT]);
const { control } = await import("./control.ts");

let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  harness = await startSwapHarness("swap-rerun");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

interface Places {
  readonly log: string[];
  trackPart: (options: {
    make: typeof control;
    part: string;
  }) => ReturnType<typeof control>;
}

// The control is handed in, so the module needs no import of the package.
const PLACES_V1 = `export const log = (globalThis.swapRerunLog ??= []);
export function trackPart({ make, part }) {
  const label = part;
  return make(element => {
    log.push("v1 measure " + label + " " + element.name);
    return () => log.push("cleanup " + label);
  });
}
`;

// The new code reads a variable the old closure never had, which no re-pointing can give it.
const PLACES_V2 = `export const log = (globalThis.swapRerunLog ??= []);
export function trackPart({ make, part }) {
  const label = part.toUpperCase();
  const suffix = "!";
  return make(element => {
    log.push("v2 measure " + label + suffix + " " + element.name);
    return () => log.push("cleanup " + label);
  });
}
`;

test("an attachment a swapped module made at mount is made again by the new code", async () => {
  const file = active().write({
    name: "places.js",
    code: PLACES_V1
  });
  const places = await active().runner.import<Places>(file);
  const node = {
    native: {
      control: {
        name: "card-border"
      }
    }
  };
  const stop = effectRoot(() => {
    attach(node, () => places.trackPart({
      make: control,
      part: "card"
    }));
  });
  flushSync();
  assert.deepEqual(places.log, ["v1 measure card card-border"]);

  await active().edit({
    file,
    code: PLACES_V2
  });
  flushSync();
  assert.deepEqual(places.log, ["v1 measure card card-border", "cleanup card", "v2 measure CARD! card-border"]);

  stop();
  assert.equal(places.log.at(-1), "cleanup CARD");
});
