import { createLineModuleRunner } from "#src/vite/dev/runner.js";
import { changingLine, importingModule, isReadable, valueModule } from "#test/support/served-line.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// A module of a held package (svelte) keeps the code it first ran, and what the
// thread knows of it, though the server answers another one, when an app module
// that imports it evaluates again.

const HELD = "C:/app/node_modules/svelte/index.js";
const APP = "C:/app/app.ts";

test("an app module evaluated again keeps the held package it first ran, whatever the server answers now", async () => {
  const served = new Map<string, object>([
    [HELD, valueModule({
      id: HELD,
      value: "first"
    })],
    [APP, importingModule({
      id: APP,
      dependency: HELD
    })]
  ]);
  const { runner } = createLineModuleRunner({ line: changingLine(served) });
  const first: unknown = await runner.import(APP);
  assert.ok(isReadable(first));
  assert.equal(first.read(), "first");

  served.set(
    HELD, valueModule({
    id: HELD,
    value: "second"
  })
  );
  const app = runner.evaluatedModules.getModuleByUrl(APP);
  assert.ok(app !== undefined);
  runner.evaluatedModules.invalidateModule(app);
  const again: unknown = await runner.import(APP);
  assert.ok(isReadable(again));
  assert.equal(again.read(), "first");
  // What the thread compares the server's answers with is still the code it ran, so a later revalidation sees the package changed
  const held = runner.evaluatedModules.getModuleByUrl(HELD);
  assert.match(JSON.stringify(held?.meta), /first/u);
  assert.doesNotMatch(JSON.stringify(held?.meta), /second/u);
  await runner.close();
});
