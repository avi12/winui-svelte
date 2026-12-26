import { bindingsFolderOf, createBindingFollower } from "./follow-bindings.ts";
import type { BindingReporter } from "./follow-bindings.ts";
import type { SwapResult } from "#src/vite/dev/swap/state/swap-result.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

// A folder written like an installed package's bindings, watched and edited the way a regeneration edits it.

const SETTLED_MILLISECONDS = 8000;
const cache = createRequire(import.meta.url).cache;
let folder = "";
let counter = 0;

function thing({ word, methods = "" }: {
  readonly word: string;
  readonly methods?: string;
}) {
  return `class Thing {
    greet() { return '${word}'; }
    ${methods}
}
exports.Thing = Thing;
`;
}

function registering(methods: readonly string[]) {
  return `const WinGuid = { parse: id => id };
const DynWinRtMethodSig = class { addOut() { return this; } };
const DynWinRtType = { hstring() {}, i32() {}, registerInterface() { return { addMethod() { return this; } }; } };
const IID_IThing = WinGuid.parse('9e365e57-48b2-4160-956f-c7385120bbfc');
const registered = DynWinRtType.registerInterface(
        "IThing", IID_IThing)
${methods.map(method => `        .addMethod(${method})`).join("\n")};
class Thing { greet() { return '${methods.length}'; } }
exports.Thing = Thing;
`;
}

before(() => {
  folder = mkdtempSync(path.join(tmpdir(), "winui-follow-"));
});

after(() => {
  rmSync(folder, {
    recursive: true,
    force: true
  });
});

function start(text: string) {
  counter += 1;
  const root = path.join(folder, `app-${counter}`, "dist", "bindings", "deep", "deeper");
  mkdirSync(root, { recursive: true });
  const file = path.join(root, "Thing.js");
  writeFileSync(file, text);
  const results: SwapResult[] = [];
  const lines: string[] = [];
  const failures: Error[] = [];
  const reporter: BindingReporter = {
    log: line => lines.push(line),
    reportResult: result => results.push(result),
    reportFailure: error => failures.push(error)
  };
  const follower = createBindingFollower(cache);
  follower.connect(reporter);
  const exports = createRequire(file)(file);
  follower.watch(file);
  async function settles(count: number) {
    const deadline = Date.now() + SETTLED_MILLISECONDS;
    while (results.length < count && failures.length === 0 && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }

  return {
    file,
    exports,
    results,
    lines,
    failures,
    settles,
    follower
  };
}

test("the folder of a binding is the bindings folder of its package, however deep the file is", () => {
  assert.equal(bindingsFolderOf("C:\\app\\node_modules\\winui-svelte\\dist\\bindings\\a\\b\\C.js"), "C:\\app\\node_modules\\winui-svelte\\dist\\bindings");
  assert.equal(bindingsFolderOf("C:\\app\\src\\bindings\\C.js"), undefined);
});

test("a file two folders below the index, written, runs in the objects the thread holds", async () => {
  const run = start(thing({ word: "one" }));
  const old = new run.exports.Thing();
  await new Promise(resolve => setTimeout(resolve, 300));
  const edited = thing({
     word: "two",
     methods: "extra() { return 'added'; }" 
  });
  writeFileSync(run.file, edited);
  await run.settles(1);
  run.follower.close();
  assert.deepEqual(run.failures, []);
  assert.deepEqual(run.results, [{ kind: "applied" }]);
  assert.equal(old.greet(), "two");
  assert.equal(old.extra(), "added");
});

test("a file that throws is reported and changes nothing, and the next save that works is taken", async () => {
  const run = start(thing({ word: "one" }));
  const old = new run.exports.Thing();
  await new Promise(resolve => setTimeout(resolve, 300));
  writeFileSync(run.file, "throw new Error('half written');\n");
  await run.settles(1);
  assert.match(String(run.failures[0]), /half written/u);
  assert.equal(old.greet(), "one");
  run.failures.length = 0;
  writeFileSync(run.file, thing({ word: "three" }));
  await run.settles(1);
  run.follower.close();
  assert.equal(old.greet(), "three");
});

test("a changed signature on a registered interface refuses the change and says why", async () => {
  const host = "\"get_Host\", new DynWinRtMethodSig().addOut(DynWinRtType.hstring())";
  const port = "\"get_Port\", new DynWinRtMethodSig().addOut(DynWinRtType.i32())";
  const next = "\"get_Next\", new DynWinRtMethodSig().addOut(DynWinRtType.i32())";
  const run = start(registering([host, port]));
  const old = new run.exports.Thing();
  await new Promise(resolve => setTimeout(resolve, 500));
  writeFileSync(run.file, registering([host, port.replace("i32", "hstring")]));
  await run.settles(1);
  assert.equal(run.results[0]?.kind, "failed");
  assert.match(JSON.stringify(run.results[0]), /changes method 1 \(get_Port\) of IThing/u);
  assert.equal(old.greet(), "2");
  writeFileSync(run.file, registering([host, port, next]));
  await run.settles(2);
  run.follower.close();
  assert.deepEqual(run.results[1], { kind: "applied" });
  assert.equal(old.greet(), "3");
});
