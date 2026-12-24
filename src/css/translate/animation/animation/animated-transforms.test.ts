import { translate } from "./test-support/fixtures.ts";
import { type AnimationPlan, resolved } from "#src/css/translate/animation/declared/animation-members.js";
import { startAnimations } from "#src/css/translate/animation/animation-start.js";
import { parseEasing } from "#src/css/translate/animation/easing.js";
import { easedProgress } from "#src/css/translate/animation/eased-progress.js";
import { computeDeclarations, resolveBuiltVariable } from "#src/css/translate/engine/cascade.js";
import { LAZY_GROUPS } from "#src/css/translate/engine/lazy-groups.js";
import type { WriteSeam } from "#src/css/translate/engine/property-kit.js";
import { lowerDeclarations } from "#src/css/translate/properties.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// What an animated transform becomes: percentages, the third dimension, the
// element's own transform worked in, and `animation-composition`.

const PLANE = /CompositeTransform\.(\w+)/u;
const SOLID = /CompositeTransform3D\.(\w+)/u;

function lowered(css: string) {
  const { sheet, errors } = translate(css);
  const problems: string[] = [...errors];
  const { writes } = lowerDeclarations({
    computed: computeDeclarations({
      matched: sheet.rules.slice(0, 1),
      inline: []
    }),
    options: {
      elementType: "border",
      resolveVariable: resolveBuiltVariable,
      hasStyle: () => true,
      keyframes: {
        find: name => sheet.keyframes.find(keyframes => keyframes.name === name),
        isComplete: true
      },
      report: ({ message }) => problems.push(message)
    },
    extraGroups: LAZY_GROUPS.flatMap(lazy => lazy.groups())
  });
  const value = writes.find(({ target }) => target === "animation")?.value ?? "";
  return {
    writes,
    problems,
    value,
    plan: resolved.get(value) ?? null
  };
}

function valuesOf({ plan, name }: {
  plan: AnimationPlan | null;
  name: string;
}) {
  const track = plan?.specs[0]?.tracks.find(({ target }) => (PLANE.exec(target) ?? SOLID.exec(target))?.[1] === name || target === name);
  return track?.frames.map(({ value, share = 0 }) => (share === 0 ? value : `${value}px ${share * 100}%`));
}

test("a percentage in a key frame stays a share of the element until it has a size", () => {
  const { plan, problems } = lowered(".x { animation: slide 1s } @keyframes slide { from { transform: translate(-100%, 5px) translateX(10px) } }");
  assert.deepEqual(problems, []);
  assert.deepEqual(
    valuesOf({
    plan,
    name: "TranslateX"
  }), ["10px -100%", 0]
  );
  assert.deepEqual(
    valuesOf({
    plan,
    name: "TranslateY"
  }), [5, 0]
  );
});

test("one 3D function takes the whole transform to a CompositeTransform3D, which turns the other way about x and y", () => {
  const { plan } = lowered(".x { animation: turn 1s } @keyframes turn { to { transform: rotateY(90deg) rotate(10deg) translateZ(5px) } }");
  assert.deepEqual(
    valuesOf({
    plan,
    name: "RotationY"
  }), [0, -90]
  );
  assert.deepEqual(
    valuesOf({
    plan,
    name: "RotationZ"
  }), [0, 10]
  );
  assert.ok(plan?.specs[0]?.tracks.every(({ target, isTransform }) => SOLID.test(target) && !isTransform));
  assert.match(lowered(".x { animation: turn 1s } @keyframes turn { to { transform: rotateX(9deg) skewX(3deg) } }").problems.join(), /a skew cannot be animated together with a 3D transform/u);
  assert.match(lowered(".x { animation: turn 1s } @keyframes turn { to { transform: perspective(9px) } }").problems.join(), /write the perspective property on the element around this one/u);
});

test("a key frame left out is the element's own transform, and one of translate replaces the element's", () => {
  assert.deepEqual(
    valuesOf({
    plan: lowered(".x { transform: translateX(10px); animation: go 1s } @keyframes go { to { transform: translateX(30px) } }").plan,
    name: "TranslateX"
  }), [10, 30]
  );
  // The element's Translation keeps its 10 beside the animation
  assert.deepEqual(
    valuesOf({
    plan: lowered(".x { translate: 10px; animation: go 1s } @keyframes go { to { translate: 30px } }").plan,
    name: "TranslateX"
  }), [0, 20]
  );
});

test("animation-composition adds the key frames to the element's own values", () => {
  const css = ".x { opacity: 0.2; transform: translateX(10px) scale(2); animation: go 1s; animation-composition: MODE } @keyframes go { from, to { opacity: 0.3; transform: translateX(5px) scale(3) } }";
  const added = lowered(css.replace("MODE", "add")).plan;
  assert.deepEqual(
    valuesOf({
    plan: added,
    name: "Opacity"
  }), [0.5, 0.5]
  );
  assert.deepEqual(
    valuesOf({
    plan: added,
    name: "TranslateX"
  }), [15, 15]
  );
  assert.deepEqual(
    valuesOf({
    plan: added,
    name: "ScaleX"
  }), [6, 6]
  );
  assert.deepEqual(
    valuesOf({
    plan: lowered(css.replace("MODE", "accumulate")).plan,
    name: "ScaleX"
  }), [4, 4]
  );
  assert.match(lowered(".x { animation: tint 1s; animation-composition: add } @keyframes tint { to { color: red } }").problems.join(), /animation-composition: add has nothing to add to/u);
});

test("an animated transform and what WinUI refuses beside it are an error that says so", () => {
  for (const own of ["scale: 2", "rotate: 4deg", "perspective: 100px", "transform: rotateX(4deg)"]) {
    assert.match(lowered(`.x { ${own}; animation: go 1s } @keyframes go { to { translate: 3px } }`).problems.join(), /cannot be combined with an animated transform/u, own);
  }

  assert.deepEqual(lowered(".x { transform: translate(-50%, 0); transition: transform 1s; animation: go 1s } @keyframes go { to { translate: 3px } }").problems, []);
});

test("transform-origin pivots the animated transform", () => {
  const { writes } = lowered(".x { transform-origin: left top; animation: go 1s } @keyframes go { to { rotate: 90deg } }");
  assert.deepEqual(writes.filter(({ target }) => target.includes("origin")).map(({ value }) => value), ["0%,0%"]);
});

test("a named part of a view timeline is a key frame of a scroll-linked animation alone", () => {
  const css = "@keyframes reveal { entry 0% { opacity: 0 } entry 100% { opacity: 1 } }";
  assert.deepEqual(lowered(`.x { animation: reveal linear; animation-timeline: view() } ${css}`).problems, []);
  assert.match(lowered(`.x { animation: reveal 1s } ${css}`).problems.join(), /belongs to a view timeline/u);
  assert.match(lowered(`.x { animation: reveal linear; animation-timeline: scroll() } ${css}`).problems.join(), /belongs to a view timeline/u);
});

/** An element that has loaded once the test says so, with what was animated on it. */
function fakeElement() {
  const values: Record<string, number | boolean | object | null> = {
    actualWidth: 0,
    actualHeight: 0,
    isLoaded: false,
    renderTransform: null
  };
  const handlers = new Map<string, () => void>();
  const begun: string[] = [];
  const assigned: [object, unknown][] = [];
  const objects: string[] = [];
  const control = {};
  const native: WriteSeam = Object.assign(Object.create(null), {
    read: ({ property }: { property: string }) => values[property],
    subscribe(_control: object, event: string, handler: () => void) {
      handlers.set(event, handler);
      return () => handlers.delete(event);
    },
    assign: (target: object, next: object) => assigned.push([target, next]),
    setTransition({ property, xaml }: {
      property: string;
      xaml: string;
    }) {
      objects.push(`${property} ${xaml}`);
      return () => objects.push(`${property} none`);
    },
    animate({ storyboards, hasTransform }: {
      storyboards: { xaml: string }[];
      hasTransform: boolean;
    }) {
      begun.push(...storyboards.map(({ xaml }) => xaml));
      values["renderTransform"] = hasTransform ? { isComposite: true } : null;
      return () => begun.push("stopped");
    }
  });
  return {
    values,
    handlers,
    begun,
    assigned,
    objects,
    start: (value: string) => startAnimations({
      control,
      value,
      native,
      refreshText: () => undefined
    })
  };
}

test("an animation of a percentage waits for the size, and one that ends is not played again at a new one", () => {
  const { value } = lowered(".x { transform: translateX(3px); animation: slide 1s } @keyframes slide { from { transform: translateX(-100%) } }");
  const element = fakeElement();
  const stop = element.start(value);
  assert.deepEqual(element.begun, []);
  element.values["actualWidth"] = 80;
  element.values["actualHeight"] = 20;
  element.handlers.get("SizeChanged")?.();
  assert.deepEqual(element.begun, [], "not loaded yet");
  element.values["isLoaded"] = true;
  element.handlers.get("Loaded")?.();
  assert.equal(element.begun.length, 1);
  assert.match(element.begun[0] ?? "", /Value="-80"/u);
  assert.deepEqual(element.assigned.at(-1), [{ isComposite: true }, { translateX: 3 }], "at rest it is where the rules put it");
  element.values["actualWidth"] = 90;
  element.handlers.get("SizeChanged")?.();
  assert.equal(element.begun.length, 1);
  stop?.();
  assert.equal(element.begun.at(-1), "stopped");
  assert.equal(element.handlers.size, 0);
});

test("a 3D animation is given a CompositeTransform3D about the pivot, taken off with it", () => {
  const { value } = lowered(".x { transform-origin: left; animation: turn 1s infinite } @keyframes turn { to { rotate: y 360deg } }");
  const element = fakeElement();
  Object.assign(element.values, {
    actualWidth: 80,
    actualHeight: 20,
    isLoaded: true
  });
  const stop = element.start(value);
  assert.match(element.objects[0] ?? "", /^Transform3D <CompositeTransform3D CenterX="0" CenterY="10" CenterZ="0"/u);
  stop?.();
  assert.equal(element.objects.at(-1), "Transform3D none");
});

test("linear() is lines between its points, mirrored with a reversed animation", () => {
  const easing = parseEasing("linear(0, 0.2 60%, 1)");
  assert.ok(easing !== null);
  assert.equal(
    easedProgress({
    easing,
    progress: 0.3
  }).toFixed(2), "0.10"
  );
  assert.equal(
    easedProgress({
    easing,
    progress: 0.8
  }).toFixed(2), "0.60"
  );
  const { value } = lowered(".x { animation: fade 1s linear(0, 0.2 60%, 1) reverse } @keyframes fade { from { opacity: 0 } to { opacity: 1 } }");
  const element = fakeElement();
  element.start(value);
  assert.match(element.begun[0] ?? "", /KeyTime="0:00:00.400" Value="0.2"/u);
});
