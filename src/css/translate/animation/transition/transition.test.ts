import { easedTransitionGroups, type EasingHost, usesEasedTransforms } from "./eased-transition.ts";
import type { Rule } from "#src/css/translate/types.js";
import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import assert from "node:assert/strict";
import { mock, test } from "node:test";

function lowered(declarations: string) {
  return lower({
    elementType: null,
    declarations
  });
}

function targets(declarations: string) {
  return lowered(declarations).writes.map(([target]) => target);
}

test("the longhands are matched up by the property list, a shorter list repeating", () => {
  assert.deepEqual(lowered("transition-property: opacity, scale, translate; transition-duration: 1s, 200ms").writes, [
    ["OpacityTransition", "<ScalarTransition Duration=\"0:0:1.000\"/>"],
    ["ScaleTransition", "<Vector3Transition Duration=\"0:0:0.200\"/>"],
    ["TranslationTransition", "<Vector3Transition Duration=\"0:0:1.000\"/>"]
  ]);
});

test("a longhand after the shorthand changes that part alone, and the shorthand resets them all", () => {
  assert.deepEqual(lowered("transition: opacity 1s; transition-duration: 300ms").writes, [["OpacityTransition", "<ScalarTransition Duration=\"0:0:0.300\"/>"]]);
  assert.deepEqual(lowered("transition-duration: 300ms; transition: opacity 1s").writes, [["OpacityTransition", "<ScalarTransition Duration=\"0:0:1.000\"/>"]]);
});

test("the parts of an item come in any order, and one is all, at once and eased by default", () => {
  assert.deepEqual(targets("transition: 200ms opacity"), ["OpacityTransition"]);
  assert.deepEqual(targets("transition: 200ms"), ["OpacityTransition", "TranslationTransition", "ScaleTransition", "RotationTransition"]);
  assert.deepEqual(lowered("transition: all").writes, []);
  assert.deepEqual(lowered("transition-property: none; transition-duration: 1s").writes, []);
});

test("all takes in what the rules give a value WinUI can animate, and a keyword property where it may step", () => {
  assert.deepEqual(targets("width: 10px; color: red; height: auto; background-color: red; transition: all 1s").slice(4), [
    "BackgroundTransition",
    "color-transition",
    "width-transition"
  ]);
  assert.ok(targets("display: none; transition: all 1s allow-discrete").includes("visibility-transition"));
  assert.deepEqual(targets("display: none; transition: all 1s").includes("visibility-transition"), false);
});

test("a wrong word is an error of the property it stands in", () => {
  assert.match(lowered("transition: opacity 1s sideways").errors.join(), /transition: expected a property, a duration, a timing function, a delay and allow-discrete, each once, found "sideways"/u);
  assert.match(lowered("transition-duration: fast").errors.join(), /transition-duration: expected a time in s or ms, found "fast"/u);
  assert.match(lowered("transition-timing-function: bouncy").errors.join(), /transition-timing-function: expected a timing function/u);
  assert.match(lowered("transition-behavior: allow").errors.join(), /transition-behavior: expected normal or allow-discrete/u);
});

test("transition-behavior opts a keyword property in", () => {
  assert.deepEqual(targets("display: none; transition: display 1s; transition-behavior: allow-discrete"), ["visibility-transition"]);
});

test("a transform with a timing function or a delay is eased, and one without keeps WinUI's transition", () => {
  const eased = lowered("translate: 4px; transition: translate 200ms ease-out 50ms");
  assert.deepEqual(eased.warnings, []);
  assert.deepEqual(eased.writes, [["eased-translation", "200 50 ease-out"]]);
  assert.deepEqual(targets("transition: transform 200ms ease-in"), ["eased-translation", "eased-scale", "eased-rotation"]);
  assert.deepEqual(targets("transition: all 1s, scale 200ms ease-in"), ["OpacityTransition", "TranslationTransition", "RotationTransition", "eased-scale"]);
});

test("linear() eases by its points", () => {
  const [[, value] = ["", ""]] = lowered("opacity: 0.5; transition: opacity 1s linear(0, 0.2 60%, 1)").writes;
  assert.partialDeepStrictEqual(JSON.parse(value), { easing: "linear(0, 0.2 60%, 1)" });
});

test("a change is run from where the property is, a change cut short from where it had come to", async () => {
  const runs: Pick<Parameters<EasingHost["run"]>[0], "from" | "to">[] = [];
  const [group] = easedTransitionGroups({
    run({ from, to }) {
      runs.push({
        from: from.map(value => Number(value.toFixed(2))),
        to
      });
    }
  });
  const handler = group?.writes?.["eased-translation"];
  const control = {};
  const translation = {
    x: 0,
    y: 0,
    z: 0
  };
  const now = mock.method(performance, "now", () => 0);
  async function change(x: number) {
    translation.x = x;
    const undo = handler?.({
      control,
      value: "100 0 linear",
      native: Object.assign(Object.create(null), { read: () => ({ ...translation }) }),
      refreshText: () => undefined
    });
    await Promise.resolve();
    undo?.();
  }

  await change(0);
  assert.deepEqual(runs, [], "the first value is not a change");
  await change(10);
  now.mock.mockImplementation(() => 50);
  await change(0);
  now.mock.restore();
  assert.deepEqual(runs, [
    {
      from: [0, 0, 0],
      to: [10, 0, 0]
    },
    {
      from: [5, 0, 0],
      to: [0, 0, 0]
    }
  ]);
});

test("on an element drawn through its composition visual, no transition of WinUI's own is asked for", () => {
  const filtered = "filter: blur(2px); opacity: 0.5; transition: opacity 0.2s, translate 0.2s";
  assert.deepEqual(targets(filtered).filter(target => target.endsWith("Transition")), []);
  assert.ok(targets(filtered).includes("opacity-transition"));
  assert.deepEqual(lowered("clip-path: circle(5px); transition: opacity 0.2s").errors, []);
  assert.ok(targets("filter: none; transition: opacity 0.2s").includes("OpacityTransition"));
});

test("a sheet that draws through visuals carries the module that moves what they place", () => {
  function rule(declarations: Record<string, string>) {
    return {
      elementType: null,
      classes: [],
      state: null,
      specificity: 0,
      order: 0,
      resourcesXaml: null,
      declarations: Object.entries(declarations).map(([property, value]) => ({
        property,
        value,
        isImportant: false,
        at: {
          line: 1,
          column: 1
        }
      }))
    } satisfies Rule;
  }

  const moving = rule({ "transition-property": "translate" });
  assert.equal(
    usesEasedTransforms({
    rule: moving,
    sheet: [moving]
  }), false
  );
  assert.equal(
    usesEasedTransforms({
    rule: moving,
    sheet: [moving, rule({ "clip-path": "circle(5px)" })]
  }), true
  );
  assert.equal(
    usesEasedTransforms({
    rule: moving,
    sheet: [moving, rule({ "clip-path": "none" })]
  }), false
  );
});
