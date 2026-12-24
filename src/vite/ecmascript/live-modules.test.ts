import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

// A real dev server and module runner: what a top-level `using` and a text import do when their file is saved.

let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  harness = await startSwapHarness("ecmascript");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

interface Connection {
  readonly log: string[];
  readonly made: { readonly at: string };
  readonly read: () => string;
}

const LOG_MODULE = "export const log = [];\n";
const CONNECTION_V1 = `import { log } from "./log.js";
export { log };
let opened = 0;
function open(name) {
  opened += 1;
  log.push("open " + name + opened);
  return { name: name + opened, [Symbol.dispose]() { log.push("close " + this.name); } };
}
using connection = open("one");
export const made = Object.assign({}, { at: connection.name });
log.push("end of the module");
export function read() { return "v1 " + connection.name; }
`;

test("a top-level using is disposed where each evaluation ends, so a swap finds nothing of the old one open", async () => {
  active().write({
    name: "log.js",
    code: LOG_MODULE
  });
  const file = active().write({
    name: "connection.js",
    code: CONNECTION_V1
  });
  const connection = await active().runner.import<Connection>(file);
  assert.deepEqual(connection.log, ["open one1", "end of the module", "close one1"]);

  await active().edit({
    file,
    code: CONNECTION_V1.replace("\"v1 \"", "\"v2 \"")
  });

  // The saved module opens a resource of its own and disposes it; what it kept from before is kept
  assert.deepEqual(connection.log.slice(3), ["open one2", "end of the module", "close one2"]);
  assert.equal(connection.read(), "v2 one2");
  assert.equal(connection.made.at, "one1");
});

interface Notes {
  readonly count: () => number;
  readonly shown: () => string;
  readonly later: () => Promise<string>;
}

test("a saved text file reaches the module that imports it, whose state stays", async () => {
  const note = active().write({
    name: "note.txt",
    code: "first"
  });
  const file = active().write({
    name: "notes.ts",
    code: `import note from "./note.txt" with { type: "text" };
let calls = 0;
export const count = () => (calls += 1);
export const shown = () => note;
export const later = async () => (await import("./note.txt", { with: { type: "text" } })).default;
`
  });
  const notes = await active().runner.import<Notes>(file);
  assert.equal(notes.shown(), "first");
  assert.equal(await notes.later(), "first");
  assert.equal(notes.count(), 1);

  await active().edit({
    file: note,
    code: "second"
  });

  assert.equal(notes.shown(), "second");
  assert.equal(await notes.later(), "second");
  assert.equal(notes.count(), 2);
});

test("a saved JSON file does the same", async () => {
  const data = active().write({
    name: "data.json",
    code: "{ \"a\": 1 }"
  });
  const file = active().write({
    name: "data-reader.ts",
    code: "import data from \"./data.json\" with { type: \"json\" };\nexport const shown = () => data.a;\n"
  });
  const reader = await active().runner.import<{ readonly shown: () => number }>(file);
  assert.equal(reader.shown(), 1);
  await active().edit({
    file: data,
    code: "{ \"a\": 2 }"
  });
  assert.equal(reader.shown(), 2);
});

test("a text import whose path only the running code knows says so", async () => {
  const file = active().write({
    name: "unknown.ts",
    code: "const name = \"./note.txt\";\nexport const text = await import(name, { with: { type: \"text\" } });\n"
  });
  await assert.rejects(active().runner.import(file), /the path of a text import must be a string or a template literal/u);
});
