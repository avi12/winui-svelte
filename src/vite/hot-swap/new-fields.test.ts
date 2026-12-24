import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

// A class that gains fields swaps while instances made before the swap go on:
// each of the new fields begins as they are first asked for it.

let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  harness = await startSwapHarness("new-fields");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

interface Meter {
  readonly count: number;
  add: () => number;
  names: string[];
}

const BEFORE = `  count = 1;
  add() { this.count += 1; return this.count; }
`;
const AFTER = `  count = 1;
  #step = 10;
  names = ["first"];
  steps = [this.#step, this.#step];
  sum = times => this.steps.slice(0, times).reduce((total, step) => total + step, 0);
  add() { this.names.push("again"); this.count += this.sum(this.names.length); return this.count; }
`;

async function swapped({ name, declare }: {
  name: string;
  declare: (body: string) => string;
}) {
  const file = active().write({
    name,
    code: declare(BEFORE)
  });
  const module = await active().runner.import<{ meter: new () => Meter }>(file);
  const [old, other] = [new module.meter(), new module.meter()];
  old.add();
  await active().edit({
    file,
    code: declare(AFTER)
  });
  return {
    old,
    other,
    fresh: new module.meter()
  };
}

const DECLARED = new Map([
  ["a class declaration", (body: string) => `export class meter {\n${body}}\n`],
  ["a class a name is given", (body: string) => `export const meter = class {\n${body}};\n`]
]);

for (const [what, declare] of DECLARED) {
  test(`an object of ${what} begins the fields a swap added, each object its own`, async () => {
    const { old, other, fresh } = await swapped({
      name: `${what.replaceAll(" ", "-")}.js`,
      declare
    });

    assert.equal(old.count, 2, "what it had is kept");
    assert.equal(old.add(), 22);
    assert.equal(old.add(), 42);
    assert.deepEqual(old.names, ["first", "again", "again"]);
    assert.deepEqual(other.names, ["first"]);
    assert.equal(fresh.add(), 21);
    assert.equal(Object.keys(fresh).includes("names"), true);
  });
}

test("a field written before it is read keeps what was written", async () => {
  const { old } = await swapped({
    name: "written.js",
    declare: body => `export class meter {\n${body}}\n`
  });
  old.names = ["mine"];
  assert.deepEqual(old.names, ["mine"]);
  assert.equal(Object.hasOwn(old, "names"), true);
});
