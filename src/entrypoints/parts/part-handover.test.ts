import { definePart } from "./define-part.ts";
import { partsRegistry } from "./part-group.ts";
import { runParts } from "./run-parts.ts";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

// Parts in a real module that is edited: what a stop hands over when the save changed the variables it is kept in.

globalThis.__WINUI_DEV__ = true;

const API_KEY = "partHandoverApi";

interface PartModule {
  readonly previous: readonly unknown[];
  readonly lines: readonly string[];
}

let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  Object.defineProperty(globalThis, API_KEY, {
    value: {
      definePart,
      runParts
    }
  });
  harness = await startSwapHarness("part-handover");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

// A module as an app writes it: a factory makes the part, and the module runs it. `previous` lists what each start was
// given. The other part stops first and takes its time, so that the first is called between the save and its stop
function partCode({ name, body }: {
  name: string;
  body: string;
}) {
  return `const { definePart, runParts } = globalThis.${API_KEY};
const seen = (globalThis.partHandover ??= {});
export const { previous, lines } = (seen["${name}"] ??= { previous: [], lines: [] });
function makePart() {
${body}
}
const part = makePart();
const slow = definePart({ name: "slow", start() {}, stop: () => new Promise(resolve => setTimeout(resolve, 50)) });
void runParts({ name: "${name}", parts: () => [part, slow], report: line => lines.push(line) });
`;
}

interface Polled {
  poll: () => unknown;
}

function isPolled(value: unknown): value is Polled {
  return typeof value === "object" && value !== null && "poll" in value;
}

async function settled(name: string) {
  const group = partsRegistry().groups.get(name);
  assert.ok(group);
  await group.queue;
  return group;
}

// Starts the part of `bodies[0]`, saves the others over it in turn, and returns its child, what each start was given and
// what the group said, with the part polled all along when `isPolling`
async function handover({ name, bodies, isPolling = false }: {
  name: string;
  bodies: readonly string[];
  isPolling?: boolean;
}) {
  const [body = "", ...saves] = bodies;
  const file = active().write({
    name: `${name}.js`,
    code: partCode({
      name,
      body
    })
  });
  const { previous, lines } = await active().runner.import<PartModule>(file);
  const group = await settled(name);
  const poll = () => {
    const value = group.running.get("child")?.value;
    return isPolled(value) ? value.poll() : undefined;
  };
  const child = poll();
  assert.ok(child !== undefined);
  const polling = isPolling ? setInterval(poll, 1) : undefined;
  for (const save of saves) {
    await active().edit({
      file,
      code: partCode({
        name,
        body: save
      })
    });
    await settled(name);
  }

  clearInterval(polling);
  return {
    previous,
    child,
    failures: lines.filter(line => line.includes("threw"))
  };
}

const CHILD = `  let child = null;
  return definePart({
    name: "child",
    start({ previous: handed }) { previous.push(handed); child = handed ?? { pid: 7 }; return { poll: () => child }; },
    stop() { return child; }
  });`;
const STATE = `  let state = { child: null };
  return definePart({
    name: "child",
    start({ previous: handed }) { previous.push(handed); state.child = handed ?? { pid: 8 }; return { poll: () => state.child }; },
    stop() { return state.child; }
  });`;
const READER = `  let child = null;
  let reader = null;
  return definePart({
    name: "child",
    start({ previous: handed }) {
      previous.push(handed);
      child = handed ?? { pid: 8 };
      reader = { detach() {} };
      return { poll: () => [child, reader] };
    },
    async stop() { await null; reader.detach(); return child; }
  });`;
const DETACH = READER.replace("return definePart", "function detach() { reader.detach(); }\n  return definePart").replace("reader.detach(); return", "detach(); return");

for (const isPolling of [false, true]) {
  const polled = isPolling ? " while it is polled" : "";
  test(`a part hands its child over when saves move the variable that holds it${polled}`, async () => {
    const { previous, child, failures } = await handover({
      name: `moved-${isPolling}`,
      bodies: [CHILD, STATE, STATE.replaceAll("state", "holder")],
      isPolling
    });
    assert.deepEqual(failures, []);
    assert.deepEqual(previous, [undefined, child, child]);
  });

  for (const [how, body] of [["in the stop", READER], ["through a function the save added", DETACH]] as const) {
    test(`a part hands its child over when the save ends, ${how}, what only the new start begins${polled}`, async () => {
      const { previous, child, failures } = await handover({
        name: `reader-${how.length}-${isPolling}`,
        bodies: [CHILD, body],
        isPolling
      });
      assert.deepEqual(failures, []);
      assert.deepEqual(previous, [undefined, child]);
    });
  }
}
