import { finishedProposals } from "./proposals.ts";
import { syntaxSamples } from "./samples.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { features } from "web-features";
import { z } from "zod";

// Everything finished is in the table: each syntax proposal of TC39's list, and each web feature that is syntax. A new
// `web-features` or a longer list fails here until its rows are written.

const covered = new Set(syntaxSamples.flatMap(({ proposals = [] }) => proposals));
const webFeatures = new Set(syntaxSamples.flatMap(({ webFeatures: ids = [] }) => ids));

test("every finished syntax proposal has a sample, and no sample names another", () => {
  const syntax = finishedProposals.filter(({ isSyntax }) => isSyntax).map(({ name }) => name);
  assert.deepEqual(syntax.filter(name => !covered.has(name)), []);
  assert.deepEqual([...covered].filter(name => !syntax.includes(name)), []);
});

const SYNTAX_KEY = /^javascript\.(?:operators|statements|grammar|classes|functions|regular_expressions)\b/u;
// The package's own name for them
const KEYS = "compat_features";
const featureSchema = z.object({
  kind: z.literal("feature"),
  [KEYS]: z.array(z.string())
});
const LEFT_OUT: Readonly<Record<string, string>> = {
  "arguments-callee": "discouraged, and an error in every module",
  "css-modules": "not finished; a component imports its .css as a sheet of the window",
  "import-assertions": "the earlier writing of import attributes, which no engine keeps",
  "import-defer": "a proposal of stage 3",
  javascript: "the language of 1995 to 2015, which every other sample is written in",
  "js-modules-service-workers": "about browsers' service workers",
  "js-modules-workers": "about browsers' workers",
  "retriable-module-loading": "about how a browser loads a module",
  with: "an error in every module"
};

test("every web feature that is syntax has a sample or a reason it has none", () => {
  const syntax = Object.entries(features).flatMap(([id, feature]) => {
    const { data } = featureSchema.safeParse(feature);
    return data?.[KEYS].some(key => SYNTAX_KEY.test(key)) === true ? [id] : [];
  });
  assert.deepEqual(syntax.filter(id => !webFeatures.has(id) && !(id in LEFT_OUT)), []);
  assert.deepEqual([...webFeatures, ...Object.keys(LEFT_OUT)].filter(id => !(id in features)), []);
});
