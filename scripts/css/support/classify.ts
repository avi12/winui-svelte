import { cssFeatures } from "./features.ts";
import type { CssFeature } from "./features.ts";
import { tryOut, Verdict } from "./probe.ts";
import type { Outcome } from "./probe.ts";
import { sample } from "./sample.ts";
import type { Samples } from "./sample.ts";
import { allSamples } from "./samples/index.ts";

// What WinUI's CSS makes of every CSS feature browsers have: each is written
// into a component and read by the validator, so the answer is what an author
// gets and never a claim. A property is tried with a few values of every kind,
// a keyword with its own name, and the rest with the samples beside this file.

const PROPERTY_PREFIX = "css.properties.";
// The data writes a remark about a feature with underscores (`4_values_for_4_corners`)
const NOTE_MARK = "_";
const PROPERTY = /^css\.properties\.([^.]+)$/u;
const PROPERTY_VALUE = /^css\.properties\.([^.]+)\.(?:.+\.)?([^.]+)$/u;
const KEYWORD = /^-?[a-z][a-z-]*$/iu;
// The data's names for a form of value that is not a keyword.
const VALUE_FORMS = new Map([
  ["percentages", "50%"],
  ["anchor-size", "anchor-size(width)"],
  ["anchor", "anchor(bottom)"],
  ["fit-content_function", "fit-content(100px)"]
]);
// A few values of every kind: a property that takes none of them takes nothing.
const ANY_VALUES = [
  "none",
  "auto",
  "normal",
  "10px",
  "1",
  "0.5",
  "red",
  "1s",
  "1px solid red",
  "1fr 1fr",
  "45deg",
  "center",
  "ease",
  "opacity",
  "opacity 0.2s ease",
  "--a",
  "\"a\"",
  "row",
  "url(\"a.png\")",
  "circle(10px)"
];

const UNTRIED = {
  verdict: Verdict.UNEXPLAINED,
  message: "nothing tries it: write a sample for it in scripts/css/support/samples",
  written: ""
} as const;

/** A CSS feature with what became of it. */
export interface Classified extends CssFeature, Outcome {
  /** How it was written; empty for a property, which is tried with several values. */
  readonly written: string;
}

function isUnder({ key, parents }: {
  key: string;
  parents: ReadonlySet<string>;
}) {
  return [...parents].some(parent => key.startsWith(`${parent}.`));
}

// The value that is taken, or else the best answer: a refusal of the whole property, then one with a reason.
function propertyOutcome(property: string) {
  const refusals: Outcome[] = [];
  for (const value of ANY_VALUES) {
    const outcome = tryOut(sample({ css: `${property}: ${value}` }));
    const isTaken = outcome.verdict === Verdict.SUPPORTED;
    const isWholeRefused = outcome.message.startsWith(`${property} has no WinUI meaning`);
    if (isTaken || isWholeRefused) {
      return outcome;
    }

    refusals.push(outcome);
  }

  return refusals.find(({ verdict }) => verdict === Verdict.UNSUPPORTED) ?? refusals.at(0) ?? UNTRIED;
}

function valueSample(key: string) {
  const [, property = "", last = ""] = PROPERTY_VALUE.exec(key) ?? [];
  const value = VALUE_FORMS.get(last) ?? (KEYWORD.test(last) ? last : "");
  const isNote = value === "";
  return isNote ? null : sample({ css: `${property}: ${value}` });
}

// How a feature fares, tried its own way; null for a note, which is nothing to write.
function attempt({ key, samples }: {
  key: string;
  samples: Samples;
}) {
  const property = PROPERTY.exec(key)?.[1];
  const written = samples.get(key) ?? valueSample(key);
  const isWritten = written !== null;
  if (isWritten) {
    return {
      ...tryOut(written),
      written: written.css
    };
  }

  const isProperty = property !== undefined;
  if (isProperty) {
    return {
      ...propertyOutcome(property),
      written: ""
    };
  }

  const isNote = key.startsWith(PROPERTY_PREFIX) || key.includes(NOTE_MARK);
  return isNote ? null : UNTRIED;
}

/**
 * Every CSS feature and whether WinUI's CSS takes it. The parts of a feature
 * that is refused are left out (its reason is theirs), and so are the data's
 * notes, which say how browsers treat a feature and are nothing to write
 * (`is_animatable`). With `prefix`, only the features whose key starts with it.
 */
export function classifyCss({ prefix = "" }: {
  prefix?: string;
} = {}) {
  const samples = allSamples();
  const refused = new Set<string>();
  const results: Classified[] = [];
  for (const feature of cssFeatures().filter(({ key }) => key.startsWith(prefix))) {
    const { key } = feature;
    const isPart = isUnder({
      key,
      parents: refused
    });
    const outcome = isPart ? null : attempt({
      key,
      samples
    });
    const isLeftOut = outcome === null;
    if (isLeftOut) {
      continue;
    }

    results.push({
      ...feature,
      ...outcome
    });
    const isRefused = outcome.verdict !== Verdict.SUPPORTED;
    if (isRefused) {
      refused.add(key);
    }
  }

  return results;
}
