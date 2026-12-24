import { rewriteClosures } from "#src/vite/hot-swap/closures/index.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import { hotSwap } from "#src/vite/hot-swap/plugin.js";
import { build, parseAst } from "vite";
import type { Rollup } from "vite";

// Each module below runs as written and with its closures hoisted (no swap
// happens), and must say the same.

const RUNTIME = pathToFileURL(path.join(import.meta.dirname, "runtime.ts")).href;
let root = "";

before(() => {
  const parent = path.join(import.meta.dirname, "..", "..", "..", "..", ".verify");
  mkdirSync(parent, { recursive: true });
  root = mkdtempSync(path.join(parent, "closures-"));
});

after(() => {
  rmSync(root, {
    recursive: true,
    force: true
  });
});

function transformed(code: string) {
  return rewriteClosures({
    code,
    program: parseAst(code),
    id: "/module.js",
    runtimeImport: RUNTIME
  });
}

interface Outcome {
  run: () => unknown;
}

let counter = 0;

async function importModule({ code, name }: {
  code: string;
  name: string;
}) {
  counter += 1;
  const file = path.join(root, `${name}-${counter}.mjs`);
  writeFileSync(file, code);
  const loaded: Outcome = await import(pathToFileURL(file).href);
  return loaded;
}

async function behaviours(code: string) {
  const rewritten = transformed(code);
  assert.ok(rewritten !== null, "the module has closures to hoist");
  const original = await importModule({
    code,
    name: "plain"
  });
  const hoisted = await importModule({
    code: rewritten.code,
    name: "hoisted"
  });
  return {
    plain: await original.run(),
    hoisted: await hoisted.run(),
    code: rewritten.code
  };
}

const CASES: Record<string, string> = {
  "a reassigned captured let, a getter and a method of a returned object": `
    function make(start) {
      let count = start;
      const step = 2;
      return {
        add() { count += step; return count; },
        get total() { return count; },
        reset: () => { count = 0; }
      };
    }
    export function run() {
      const a = make(1);
      const out = [a.add(), a.add(), a.total];
      a.reset();
      return [...out, a.total, make(10).add()];
    }`,
  "resources that closures read, each disposed once, in order": `
    export async function run() {
      const log = [];
      const open = name => ({ name, [Symbol.dispose]() { log.push("-" + name); }, async [Symbol.asyncDispose]() { log.push("~" + name); } });
      async function read() {
        using first = open("a"), second = open("b");
        await using third = open("c");
        const names = () => first.name + second.name + third.name;
        log.push(names());
      }
      await read();
      for (using each of [open("d"), open("e")]) { log.push((() => each.name)()); }
      for (await using each of [open("f")]) log.push((() => each.name)());
      for (using held = open("g"), end = null; log.length < 12;) { log.push((() => held.name)()); }
      switch (1) { case 1: { using cased = open("h"); log.push((() => cased.name)()); } }
      const later = () => { using held = open("i"); return () => held.name; };
      log.push(later()());
      return log;
    }`,
  "shadowing, in a nested block and a parameter": `
    export function run() {
      const x = "outer";
      const read = () => x;
      const nested = () => {
        const x = "inner";
        return () => x;
      };
      function shadow(x) { return () => x + "!"; }
      return [read(), nested()(), shadow("param")()];
    }`,
  "one scope per iteration of a for let, for of, for in and a block": `
    export function run() {
      const fns = [];
      for (let i = 0; i < 3; i++) { fns.push(() => i); }
      for (const v of ["a", "b"]) { fns.push(() => v); }
      for (const k in { p: 1, q: 2 }) fns.push(() => k);
      let n = 0;
      while (n < 2) { const here = n; fns.push(() => here); n++; }
      for (var w = 0; w < 2; w++) { fns.push(() => w); }
      return fns.map(f => f());
    }`,
  "a loop's variable and one of its body, read together, in loops inside loops": `
    export function run() {
      const fns = [];
      for (const v of ["a", "b"]) {
        for (let i = 0; i < 2; i++) {
          const both = v + i;
          fns.push(() => [v, i, both]);
        }
      }
      for (const v of [1, 2]) switch (v) { case 1: { const one = v; fns.push(() => [v, one]); break; } default: let other = v * 2; fns.push(() => [v, other]); }
      for (let i = 0; i < 2; i++) { switch (i) { default: let twice = i * 2; fns.push(() => [i, twice]); }}
      for (const v of ["x"]) for (let j = 0; j < 2; j++) fns.push(() => [v, j]);
      return fns.map(f => f());
    }`,
  "a loop variable changed inside the body": `
    export function run() {
      const out = [];
      for (let i = 0; i < 6; i++) {
        out.push(() => i);
        if (i % 2 === 0) { i++; }
      }
      return out.map(f => f());
    }`,
  "this, arguments and an arrow's lexical this": `
    const object = {
      value: 5,
      method() {
        const arrow = () => this.value;
        const viaArgs = function () { return arguments.length; };
        const keep = () => arguments[0];
        return [arrow(), viaArgs(1, 2, 3), keep()];
      }
    };
    class Box {
      value = 7;
      handler = () => this.value;
      later() { return () => () => this.value; }
    }
    export function run() {
      const box = new Box();
      const { handler } = box;
      return [object.method("first"), handler(), box.later()()()];
    }`,
  "super in a method of an object and a class": `
    class Base { hello() { return "base"; } }
    export function run() {
      function make() {
        class Derived extends Base { hello() { return super.hello() + "+derived"; } }
        const literal = { __proto__: { name: "proto" }, name() { return super.name; } };
        return [new Derived().hello(), typeof literal.name];
      }
      return make();
    }`,
  "destructuring declarations, defaults and rest": `
    export function run() {
      function make({ a, b: [c, d = 4] }, e = a + 1, ...rest) {
        const { f, ...others } = { f: 1, g: 2, h: 3 };
        let [x, y = 9] = [c];
        return () => [a, c, d, e, rest, f, others, x, y];
      }
      return make({ a: 1, b: [2] })();
    }`,
  "hoisted function declarations, a class and a catch parameter": `
    export function run() {
      function outer() {
        const before = inner();
        function inner() { return captured + 1; }
        var captured = 1;
        class Local { static make() { return new Local(); } who() { return "local"; } }
        try { throw new Error("boom"); } catch (error) { var read = () => error.message; }
        const make = () => Local.make().who();
        return [before, inner(), make(), read()];
      }
      return outer();
    }`,
  "switch and labelled blocks": `
    export function run() {
      function pick(kind) {
        switch (kind) {
          case 1: { const one = "one"; return () => one; }
          default: let other = "other"; return () => other;
        }
      }
      return [pick(1)(), pick(2)()];
    }`,
  "named function and class expressions that read their own name": `
    export function run() {
      const fact = function f(n) { return n <= 1 ? 1 : n * f(n - 1); };
      const make = () => { const C = class Named { static is() { return Named === C; } }; return C; };
      return [fact(5), make().is()];
    }`,
  "shorthand properties, compound assignments and calls of a captured function": `
    export function run() {
      function make() {
        let total = 0;
        const add = n => { total += n; return total; };
        const api = { add, total: () => total };
        const object = { call() { return add(1) + this.value; }, value: 10 };
        return [api, object, { add }];
      }
      const [api, object, shorthand] = make();
      api.add(5);
      shorthand.add(2);
      return [api.total(), object.call(), (0, api.add)(1)];
    }`,
  "async, generator and nested closures three deep": `
    export async function run() {
      function make(seed) {
        let state = seed;
        async function load() { await null; state += 1; return state; }
        function* count() { while (state < seed + 3) { yield () => state; state += 1; } }
        const deep = () => () => () => state;
        return { load, count, deep };
      }
      const made = make(1);
      const loaded = await made.load();
      const yielded = [...made.count()].map(f => f());
      return [loaded, yielded, made.deep()()()];
    }`,
  "an arrow whose expression is on the next line": `
    export function run() {
      const pairs = (prefix) =>
        ["a", "b"].map(word => prefix + word);
      const boxed = (value) => // the value
        ({ read: () => value });
      return [pairs("x"), boxed(3).read()];
    }`,
  "a function whose source runs elsewhere": `
    function add(first) {
      const sum = [1, 2].map(value => value + first);
      function last() { return sum.at(-1); }
      return last();
    }
    export function run() {
      return new Function("return (" + add.toString() + ")(5)")();
    }`,
  "expression-bodied arrows and a directive": `
    export const run = () => {
      "use strict";
      const twice = a => b => a + b;
      const wrap = a => ({ a, read: () => a });
      const parenthesised = a => (() => a);
      return [twice(1)(2), wrap(3).read(), parenthesised(4)()];
    };`,
  "a closure that never changes keeps its name and length": `
    export function run() {
      function make() {
        const named = (a, b = 1, c) => a;
        const method = { m(a, b) { return a; }, get x() { return 1; } };
        function declared(a, b) { return b; }
        return [named.name, named.length, method.m.name, method.m.length, declared.name, declared.length];
      }
      return make();
    }`
};

for (const [name, code] of Object.entries(CASES)) {
  test(`hoisting makes no difference: ${name}`, async () => {
    const { plain, hoisted } = await behaviours(code);
    assert.deepEqual(hoisted, plain);
  });
}

const PRODUCTION_ENTRY = `export function createMedia(start) {
  let total = start;
  return { send: value => { total += value; return total; }, get total() { return total; } };
}
console.log(createMedia(1).send(2));
`;

async function bundle(plugins: ReturnType<typeof hotSwap>) {
  const entry = path.join(root, "entry.js");
  writeFileSync(entry, PRODUCTION_ENTRY);
  const result = await build({
    root,
    configFile: false,
    logLevel: "silent",
    plugins,
    build: {
      write: false,
      minify: false,
      lib: {
        entry,
        formats: ["es"]
      }
    }
  });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap(entry => "output" in entry ? entry.output : []);
  return outputs.map((chunk: Rollup.OutputChunk | Rollup.OutputAsset) => chunk.type === "chunk" ? chunk.code : "").join("\n");
}

test("a production build is the same with the hot swap plugins as without them", async () => {
  const plain = await bundle([]);
  const withSwap = await bundle(hotSwap("client"));
  assert.ok(plain.includes("createMedia"));
  assert.equal(withSwap, plain);
  assert.ok(!withSwap.includes("__winui"));
});
