import { onDevSwap } from "#src/dev/runtime/swap-report.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

// Which code a closure runs, and which variables it is given, when a save changed what its site reads.

interface Made {
  read: () => unknown;
}

let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;
const reasons: string[] = [];

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  onDevSwap(report => reasons.push(...report.unswappable.map(entry => entry.reason)));
  harness = await startSwapHarness("scope-supply");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

async function importMake({ name, code }: {
  name: string;
  code: string;
}) {
  const file = active().write({
    name,
    code
  });
  const { make } = await active().runner.import<{ make: (run?: (read: () => unknown) => unknown) => Made }>(file);
  return {
    make,
    edit: (edited: string) => active().edit({
      file,
      code: edited
    })
  };
}

const MAKE = (body: string) => `export function make() {
  let total = 1;
${body}
}
`;

test("a method never called before many saves runs the code it was made with when none of theirs can run", async () => {
  const { make, edit } = await importMake({
    name: "method.js",
    code: MAKE("  return { read() { return \"v1 \" + total; } };")
  });
  const made = make();
  for (let iVersion = 2; iVersion <= 8; iVersion++) {
    await edit(
            MAKE(
                 `  const count = arguments.length;
  return { read() { return "v${iVersion} " + total + count; } };`
               )
          );
  }

  assert.equal(made.read(), "v1 1");
});

test("a variable is not taken for a function of the same name in another function", async () => {
  const other = `export function other() {
  function step() { return "another function"; }
  return () => step();
}
`;
  const { make, edit } = await importMake({
    name: "namesake.js",
    code: other + MAKE("  return { read: () => total };")
  });
  const made = make();
  await edit(other + MAKE("  let step = 10;\n  return { read: () => total + step };"));
  assert.equal(made.read(), 11);
});

test("a variable is not taken for a function that an earlier save removed", async () => {
  const { make, edit } = await importMake({
    name: "removed.js",
    code: MAKE("  function step() { return 3; }\n  return { read: () => total + step() };")
  });
  await edit(MAKE("  return { read: () => total };"));
  const made = make();
  await edit(MAKE("  let step = 10;\n  return { read: () => total + step };"));
  assert.equal(made.read(), 11);
});

test("a closure called before the variables of its own code are made runs its own code, not that of an earlier save", async () => {
  const early = (body: string) => `export function make(run = () => null) {
  let isOpen = false;
  function read() { ${body} }
  const first = run(read);
  const timer = { name: "timer" };
  isOpen = true;
  return { read, first };
}
`;
  const { make, edit } = await importMake({
    name: "early.js",
    code: early("return \"old \" + isOpen;")
  });
  make();
  await edit(early("return \"new \" + (isOpen ? timer.name : \"closed\");"));
  const made = make(read => read());
  assert.deepEqual({
    ...made,
    read: made.read()
  }, {
    first: "new closed",
    read: "new timer"
  });
});

test("a closure the new code makes inside an old scope is given the variable only it reads", async () => {
  const { make, edit } = await importMake({
    name: "inner.js",
    code: MAKE("  return { read() { return [1].map(value => value + total); } };")
  });
  const made = make();
  assert.deepEqual(made.read(), [2]);
  await edit(MAKE("  let step = 10;\n  return { read() { return [1].map(value => value + total + step); } };"));
  assert.deepEqual(made.read(), [12]);
});

test("a closure left by a version that threw is given the variable the next save adds", async () => {
  const code = (body: string) => `const readers = (globalThis.supplyReaders ??= []);
export function make() { return { read: () => readers[1]() }; }
function begin() {
  let total = 1;
${body}
}
begin();
`;
  const { make, edit } = await importMake({
    name: "threw.js",
    code: code("  const reader = () => total;\n  readers.push(reader);")
  });
  const logged = active().logged(/broken start/u);
  active().write({
    name: "threw.js",
    code: code("  const reader = () => total;\n  readers.push(reader);\n  throw new Error(\"broken start\");")
  });
  await logged;
  await edit(code("  let step = 10;\n  const reader = () => total + step;\n  readers.push(reader);"));
  assert.equal(make().read(), 11);
});

test("a variable whose initialiser throws in the old scope leaves the closure on the code it had", async () => {
  const code = (body: string) => `export function make() {
  let list = [];
${body}
}
`;
  const { make, edit } = await importMake({
    name: "throwing.js",
    code: code("  return { read() { return \"old \" + list.length; } };")
  });
  const [called, uncalled] = [make(), make()];
  assert.equal(called.read(), "old 0");
  await edit(code("  const first = list[0].name;\n  return { read() { return \"new \" + first; } };"));
  for (const made of [called, uncalled, called, uncalled]) {
    assert.equal(made.read(), "old 0");
  }
});

test("the closures of a site that keep their code are reported once, and push no other report out", async () => {
  const edited = MAKE("  const count = arguments.length;\n  return { read: () => total + count };");
  const edits: ((code: string) => Promise<void>)[] = [];
  for (const length of [1, 100]) {
    const { make, edit } = await importMake({
      name: `kept-${length}.js`,
      code: MAKE("  return { read: () => total };")
    });
    const kept = Array.from({ length }, () => make());
    await edit(edited);
    assert.deepEqual(new Set(kept.map(made => made.read())), new Set([1]));
    edits.push(edit);
  }

  for (const edit of edits) {
    reasons.length = 0;
    await edit(`${edited}// another save\n`);
    assert.equal(reasons.filter(reason => reason.includes("count is not available")).length, 1);
  }
});
