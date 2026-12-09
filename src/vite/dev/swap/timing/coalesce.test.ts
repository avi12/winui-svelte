import { coalesce } from "./coalesce.ts";
import { lazy } from "./lazy.ts";
import assert from "node:assert/strict";
import { mock, test } from "node:test";

const WINDOW_MILLISECONDS = 500;
const WRITES = 10;

test("ten writes in the window yield one flush with ten paths", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const flushes: ReadonlySet<string>[] = [];
    const changes = coalesce<string>({
      delay: WINDOW_MILLISECONDS,
      flush: items => flushes.push(items)
    });
    for (let i = 0; i < WRITES; i += 1) {
      changes.add(`file-${i}.ts`);
      mock.timers.tick(WINDOW_MILLISECONDS - 1);
    }

    assert.equal(flushes.length, 0);
    mock.timers.tick(1);
    assert.equal(flushes.length, 1);
    assert.equal(flushes[0]?.size, WRITES);
  } finally {
    mock.timers.reset();
  }
});

test("lazy loads once, on the first call", async () => {
  let loads = 0;
  const load = lazy(() => {
    loads += 1;
    return Promise.resolve("module");
  });
  assert.equal(loads, 0);
  assert.equal(await load(), "module");
  await load();
  assert.equal(loads, 1);
});
