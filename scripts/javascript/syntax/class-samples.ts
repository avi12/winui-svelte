import type { SyntaxSample } from "./sample.ts";

/** Syntax of classes and of what they hold. */
export const classSamples: readonly SyntaxSample[] = [
  {
    name: "class fields, public, private and static",
    edition: 2022,
    proposals: ["Class fields, Private methods, and Static class features"],
    webFeatures: ["class-syntax"],
    code: `class Counter {
  static made = 0;
  static #last = "none";
  static last() { return Counter.#last; }
  count = 1;
  "with a space" = 2;
  #step = 3;
  constructor() { Counter.made += 1; Counter.#last = "counter"; }
  get #next() { return this.count + this.#step; }
  #add() { this.count = this.#next; }
  add() { this.#add(); return this.count; }
  async *#steps() { yield this.#step; }
  async first() { for await (const step of this.#steps()) return step; }
}
const counter = new Counter();
const result = [counter.add(), counter["with a space"], await counter.first(), Counter.made, Counter.last()].join();`,
    result: "4,2,3,1,counter"
  }, {
    name: "a static block",
    edition: 2022,
    proposals: ["Class Static Block"],
    code: `class Table {
  static #rows;
  static { try { this.#rows = JSON.parse("[1, 2]"); } catch { this.#rows = []; } }
  static size() { return this.#rows.length; }
}
const result = String(Table.size());`,
    result: "2"
  }, {
    name: "a check for a private field",
    edition: 2022,
    proposals: ["Ergonomic brand checks for Private Fields"],
    code: `class Branded { #brand; static is(value) { return #brand in value; } }
const result = [Branded.is(new Branded()), Branded.is({})].join();`,
    result: "true,false"
  }, {
    name: "getters, setters, generators, computed keys and super",
    edition: 2015,
    code: `class Base { greet() { return "base"; } }
class Derived extends Base {
  get size() { return 1; }
  set size(value) { this.set = value; }
  *[Symbol.iterator]() { yield this.size; }
  ["computed" + 1]() { return super.greet(); }
}
const derived = new Derived();
derived.size = 5;
const result = [...derived, derived.set, derived.computed1()].join();`,
    result: "1,5,base"
  }, {
    name: "new.target",
    edition: 2015,
    code: "function Made() { this.how = new.target === Made ? \"new\" : \"called\"; }\nconst result = new Made().how;",
    result: "new"
  }
];
