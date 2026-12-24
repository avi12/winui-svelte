import type { SyntaxSample } from "./sample.ts";

/** Syntax of statements, functions and expressions. */
export const statementSamples: readonly SyntaxSample[] = [
  {
    name: "using in a block, in order and through an error",
    edition: 2027,
    proposals: ["Explicit Resource Management"],
    code: `const log = [];
const open = name => ({ name, [Symbol.dispose]() { log.push(name); } });
{
  using first = open("a"), second = open("b");
  using nothing = null;
  log.push(first.name + second.name + nothing);
}
try { using file = open("c"); throw new Error("failed"); } catch (error) { log.push(error.message); }
const read = () => { using file = open("d"); return () => file.name; };
log.push(read()());
const result = log.join();`,
    result: "abnull,b,a,c,failed,d,d"
  }, {
    name: "await using in a block",
    edition: 2027,
    proposals: ["Explicit Resource Management"],
    code: `const log = [];
{
  await using slow = { async [Symbol.asyncDispose]() { await null; log.push("slow"); } };
  await using quick = { [Symbol.dispose]() { log.push("quick"); } };
}
const result = log.join();`,
    result: "quick,slow"
  }, {
    name: "using in the head of a loop",
    edition: 2027,
    proposals: ["Explicit Resource Management"],
    code: `const log = [];
const files = ["a", "b"].map(name => ({ name, [Symbol.dispose]() { log.push("-" + name); }, async [Symbol.asyncDispose]() { log.push("~" + name); } }));
for (using file of files) { log.push((() => file.name)()); }
for (await using file of files) { log.push(file.name); }
const result = log.join();`,
    result: "a,-a,b,-b,a,~a,b,~b"
  }, {
    name: "using in the head of a loop that counts",
    edition: 2027,
    proposals: ["Explicit Resource Management"],
    code: `const log = [];
const open = name => ({ name, [Symbol.dispose]() { log.push("-" + name); } });
rounds: for (using file = open("a"); log.length < 3;) { for (;;) { log.push((() => file.name)()); continue rounds; } }
const result = log.join();`,
    result: "a,a,a,-a",
    isRefusedByNodeStripping: true
  }, {
    name: "using as a name",
    edition: 2015,
    code: "const using = [\"a name\"];\nusing\n[0];\nconst result = using[0];",
    result: "a name"
  }, {
    name: "async generators and for await",
    edition: 2018,
    proposals: ["Asynchronous Iteration", "Async functions"],
    webFeatures: ["async-await", "async-generators", "async-iterators"],
    code: `async function* count() { yield 1; yield* [2, 3]; }
const seen = [];
for await (const value of count()) { seen.push(value); }
const result = seen.join();`,
    result: "1,2,3"
  }, {
    name: "a catch with no binding",
    edition: 2019,
    proposals: ["Optional catch binding"],
    webFeatures: ["optional-catch-binding"],
    code: "let result;\ntry { null.field; } catch { result = \"caught\"; }",
    result: "caught"
  }, {
    name: "optional chaining and nullish coalescing",
    edition: 2020,
    proposals: ["Optional Chaining", "Nullish coalescing Operator"],
    webFeatures: ["nullish-coalescing"],
    code: "const value = { list: [() => 0] };\nconst result = [value?.list?.[0]?.(), value.none?.deep.er ?? \"none\", value.list.length ?? 1].join();",
    result: "0,none,1"
  }, {
    name: "logical assignment",
    edition: 2021,
    proposals: ["Logical Assignment Operators"],
    webFeatures: ["logical-assignments"],
    code: "let missing = null, empty = \"\", full = \"x\";\nmissing ??= 1; empty ||= 2; full &&= 3;\nconst result = [missing, empty, full].join();",
    result: "1,2,3"
  }, {
    name: "numeric separators and BigInt",
    edition: 2021,
    proposals: ["Numeric separators", "BigInt"],
    webFeatures: ["numeric-separators", "number"],
    code: "const result = [1_000n * 2n, 0xff_ff, 0b1010, 0o17, 1e1_0, { 1n: \"key\" }[1]].join();",
    result: "2000,65535,10,15,10000000000,key"
  }, {
    name: "exponentiation",
    edition: 2016,
    proposals: ["Exponentiation operator"],
    webFeatures: ["exponentiation"],
    code: "let power = 2;\npower **= 3;\nconst result = String(power ** 2);",
    result: "64"
  }, {
    name: "rest and spread, destructuring and defaults",
    edition: 2018,
    proposals: ["Rest/Spread Properties"],
    webFeatures: ["destructuring", "spread", "let-const", "array", "object-object"],
    code: `const { a, b: { c = 3 } = {}, ...others } = { a: 1, d: 4, e: 5 };
const [first, , third = 9, ...rest] = [1, 2, undefined, 4, 5];
const copy = { ...others, a, ...null };
const result = JSON.stringify([c, first, third, rest, copy]);`,
    result: "[3,1,9,[4,5],{\"d\":4,\"e\":5,\"a\":1}]"
  }, {
    name: "trailing commas in parameters and calls",
    edition: 2017,
    proposals: ["Trailing commas in function parameter lists and calls"],
    webFeatures: ["functions"],
    code: "function add(first, second = 2,) { return first + second; }\nconst result = String(add(1,));",
    result: "3"
  }, {
    name: "templates, and tags that take any escape",
    edition: 2018,
    proposals: ["Lifting template literal restriction"],
    webFeatures: ["template-literals", "strings", "unicode-point-escapes"],
    code: "const raw = ({ raw, 0: cooked }) => raw[0] + (cooked === undefined);\nconst result = raw`\\unicode` + `${1 + 1}` + \"\\u{61}\";",
    result: "\\unicodetrue2a"
  }, {
    name: "line separators in a string",
    edition: 2019,
    proposals: ["JSON superset"],
    code: "const result = String(\"\u2028\u2029\".length);",
    result: "2"
  }, {
    name: "generators, iterators and labels",
    edition: 2015,
    proposals: ["for-in mechanics"],
    webFeatures: ["generators", "iterators"],
    code: `function* numbers() { const sent = yield 1; yield sent; }
const walk = numbers();
const seen = [walk.next().value, walk.next(5).value];
outer: for (const key in { a: 1, b: 2 }) { for (;;) { seen.push(key); continue outer; } }
const result = seen.join();`,
    result: "1,5,a,b"
  }
];
