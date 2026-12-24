import { BEHAVIOUR_ONLY, builtInProposals, missingBuiltIns } from "./built-ins.ts";
import { recordedEngines, runningEngine } from "./engines.ts";
import { PAGE_FILE, withTables } from "./page.ts";
import { finishedProposals } from "#scripts/javascript/syntax/proposals.ts";
import { builtIns } from "#src/ecmascript/catalogue.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// docs/guide/javascript.md says what each engine has. The engines answered for themselves, and the one that runs this
// test is asked again.

const UPDATE = "run scripts/javascript/support/update.ts with this engine";

test("the running engine still lacks what the page says it does", () => {
  const { name } = runningEngine();
  const recorded = recordedEngines().find(engine => engine.name === name);
  assert.ok(recorded !== undefined, `${name} was never asked: ${UPDATE}`);
  assert.deepEqual(missingBuiltIns(), recorded.missing, UPDATE);
});

test("the page has the tables of the engines' answers", () => {
  const page = readFileSync(PAGE_FILE, "utf8").replaceAll("\r\n", "\n");
  assert.equal(
    page, withTables({
    page,
    engines: recordedEngines()
  }), UPDATE
  );
});

test("every finished built-in is asked for, or is named as nothing to ask for", () => {
  const named = new Set([...builtInProposals.map(({ proposal }) => proposal), ...Object.keys(BEHAVIOUR_ONLY)]);
  assert.deepEqual(finishedProposals.filter(({ name, isSyntax }) => !isSyntax && !named.has(name)), []);
  assert.deepEqual([...named].filter(name => !finishedProposals.some(proposal => proposal.name === name)), []);
});

test("this package adds every finished built-in an engine lacks, but Temporal", () => {
  const added = new Set(builtIns().map(({ owner, name }) => `${owner}.${name}`));
  const lacked = new Set(recordedEngines().flatMap(({ missing }) => missing));
  assert.deepEqual([...lacked].filter(name => !added.has(name)), ["Temporal", "Date.prototype.toTemporalInstant"]);
});
