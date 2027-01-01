import { onDevSwap } from "#src/dev/runtime/swap-report.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

// What a closure made before a save does when the save replaced a variable its scope holds.

interface Child {
  readonly pid: number;
}

interface Runner {
  start: () => Child;
  release: () => unknown;
}

let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;
const reasons: string[] = [];

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  onDevSwap(report => reasons.push(...report.unswappable.map(entry => entry.reason)));
  harness = await startSwapHarness("replaced-variables");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

const RUNNER = (body: string) => `export function makeRunner() {
${body}
}
`;
const CHILD = RUNNER(
                `  let child = null;
  return { start() { child = { pid: 7 }; return child; }, release() { return child; } };`
              );
const STATE = RUNNER(
                `  let state = { child: null };
  return { start() { state.child = { pid: 7 }; return state.child; }, release() { return state.child; } };`
              );

async function runnerOf({ name, code }: {
  name: string;
  code: string;
}) {
  const file = active().write({
    name,
    code
  });
  const module = await active().runner.import<{ makeRunner: () => Runner }>(file);
  return {
    file,
    module
  };
}

// The reasons the swaps report, among them those of the closures called since the last one
async function reasonsOfNextSwap({ file, code }: {
  file: string;
  code: string;
}) {
  reasons.length = 0;
  await active().edit({
    file,
    code: `${code}// another save\n`
  });
  return reasons.filter(reason => reason.includes("keeps its code"));
}

test("a closure whose variable a save replaced keeps its code and its value, and the report names both variables", async () => {
  const { file, module } = await runnerOf({
    name: "replaced.js",
    code: CHILD
  });
  const runner = module.makeRunner();
  const child = runner.start();
  await active().edit({
    file,
    code: STATE
  });
  assert.equal(runner.release(), child);
  assert.deepEqual(module.makeRunner().start(), child);
  const kept = await reasonsOfNextSwap({
    file,
    code: STATE
  });
  assert.match(kept[0] ?? "", /state .*child/u);
  assert.equal(runner.release(), child);
});

test("a variable renamed twice in two saves is not begun anew", async () => {
  const { file, module } = await runnerOf({
    name: "renamed-twice.js",
    code: CHILD
  });
  const runner = module.makeRunner();
  const child = runner.start();
  await active().edit({
    file,
    code: STATE
  });
  await active().edit({
    file,
    code: STATE.replaceAll("state", "holder")
  });
  assert.equal(runner.release(), child);
});

test("a parameter replaced by a variable keeps the value the parameter held", async () => {
  const code = `export function makeRunner(child = { pid: 9 }) {
  return { start() { return child; }, release() { return child; } };
}
`;
  const { file, module } = await runnerOf({
    name: "parameter.js",
    code
  });
  const runner = module.makeRunner();
  await active().edit({
    file,
    code: STATE
  });
  assert.deepEqual(runner.release(), { pid: 9 });
});

test("a function the save added that reads the replacement is not given to the closure either", async () => {
  const { file, module } = await runnerOf({
    name: "through-function.js",
    code: CHILD
  });
  const runner = module.makeRunner();
  const child = runner.start();
  const code = RUNNER(
                 `  let state = { child: null };
  function current() { return state.child; }
  return { start() { state.child = { pid: 7 }; return current(); }, release() { return current(); } };`
               );
  await active().edit({
    file,
    code
  });
  assert.equal(runner.release(), child);
  const kept = await reasonsOfNextSwap({
    file,
    code
  });
  assert.match(kept[0] ?? "", /state .*child/u);
});

test("a save that removes what holds no state and adds a variable still gives the closure the variable", async () => {
  const { file, module } = await runnerOf({
    name: "stateless.js",
    code: RUNNER(
            `  let child = { pid: 7 };
  const LIMIT = 5;
  const double = value => value * 2;
  function triple(value) { return value * 3; }
  return { start() { return child; }, release() { return [child.pid, double(LIMIT), triple(LIMIT)]; } };`
          )
  });
  const runner = module.makeRunner();
  assert.deepEqual(runner.release(), [7, 10, 15]);
  await active().edit({
    file,
    code: RUNNER(
            `  let child = { pid: 7 };
  let count = 0;
  return { start() { return child; }, release() { count += 1; return [child.pid, count]; } };`
          )
  });
  assert.deepEqual(runner.release(), [7, 1]);
  assert.deepEqual(runner.release(), [7, 2]);
});

test("a variable that a later save adds beside the others is given, though an earlier save removed one", async () => {
  const code = (body: string) => RUNNER(
                                   `  let child = { pid: 7 };
${body}`
                                 );
  const { file, module } = await runnerOf({
    name: "later.js",
    code: code(
            `  let count = 0;
  return { start() { return child; }, release() { count += 1; return count; } };`
          )
  });
  const runner = module.makeRunner();
  assert.equal(runner.release(), 1);
  await active().edit({
    file,
    code: code("  return { start() { return child; }, release() { return child.pid; } };")
  });
  assert.equal(runner.release(), 7);
  await active().edit({
    file,
    code: code(
            `  let name = "a";
  return { start() { return child; }, release() { return child.pid + name; } };`
          )
  });
  assert.equal(runner.release(), "7a");
});
