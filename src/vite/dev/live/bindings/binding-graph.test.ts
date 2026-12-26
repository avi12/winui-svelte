import { reevaluationSet, staticRequiresOf } from "./binding-graph.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";

const FILE = path.resolve("C:/bindings/a/Thing.js");
const SOURCE = `const { DynWinRtType } = require('@microsoft/dynwinrt');
const { IID_Thing } = require('./Ids.js');
require('../Side.js');
let __m_Lazy;
const __load_Lazy = () => (__m_Lazy ??= require('./Lazy.js'));
`;

test("a binding takes at load what it requires on a line of its own, and not what it requires later", () => {
  const files = staticRequiresOf({
    file: FILE,
    source: SOURCE
  }).map(file => path.basename(file));
  assert.deepEqual(files, ["dynwinrt", "Ids.js", "Side.js"]);
});

test("the files that take a value from a changed file follow it, one after the other", () => {
  const importers = new Map([["ids", ["thing"]], ["thing", ["panel"]], ["other", ["unrelated"]]]);
  const set = reevaluationSet({
    changed: ["ids"],
    importersOf: file => importers.get(file) ?? []
  });
  assert.deepEqual([...set].toSorted(), ["ids", "panel", "thing"]);
});

test("an import circle ends", () => {
  const importers = new Map([["a", ["b"]], ["b", ["a"]]]);
  const set = reevaluationSet({
    changed: ["a"],
    importersOf: file => importers.get(file) ?? []
  });
  assert.deepEqual([...set].toSorted(), ["a", "b"]);
});
