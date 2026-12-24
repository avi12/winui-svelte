import { implicitSteps } from "./implicit-steps.ts";
import { IDENTITY, type Matrix } from "./matrix.ts";
import { placedMatrix, placementText, SolidTarget, translationText } from "./solid-placement.ts";
import { solidWrites } from "./solid-writes.ts";
import { listMatrix, parseSolidList } from "./solid-list.ts";
import type { WriteSeam } from "#src/css/translate/engine/property-kit.js";
import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
import { test } from "node:test";

const SIZE = {
  width: 200,
  height: 100
};
// A change of the size is placed, and its transition put back, by timers that follow it
const PLACED_MILLISECONDS = 20;
const COLUMNS = 4;
const DIGITS = 6;

function rounded(matrix: Matrix) {
  return matrix.map(value => Number(value.toFixed(DIGITS)) + 0);
}

function lowered(declarations: string) {
  return lower({
    elementType: null,
    declarations
  });
}

function stepsOf(value: string) {
  const list = parseSolidList(value);
  assert.ok(list.isValid, value);
  return list.steps;
}

// Where a point of the element lands, the projection divided out.
function moved({ matrix, point: [x, y] }: {
  matrix: Matrix;
  point: readonly [number, number];
}) {
  const [toX = 0, toY = 0, , depth = 1] = Array.from({ length: COLUMNS }, (_unused, column) => (
    x * (matrix[column] ?? 0) + y * (matrix[COLUMNS + column] ?? 0) + (matrix[COLUMNS * (COLUMNS - 1) + column] ?? 0)
  ));
  return [toX / depth, toY / depth].map(value => Number(value.toFixed(DIGITS)) + 0);
}

function placementOf(declarations: string) {
  const text = lowered(declarations).writes.find(([target]) => target === SolidTarget.MATRIX)?.[1] ?? "";
  const placement = placementText.read(text);
  assert.ok(placement !== null, declarations);
  return placement;
}

test("the matrix of a list is CSS's: matrix3d() of the same numbers", () => {
  assert.deepEqual(
    rounded(
      listMatrix({
        steps: stepsOf("translate3d(10px, 20px, 30px) scale3d(2, 3, 4)"),
        size: SIZE
      })
    ), [2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0, 10, 20, 30, 1]
  );
  assert.deepEqual(
    rounded(
      listMatrix({
        steps: stepsOf("matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 20, 30, 1)"),
        size: SIZE
      })
    ), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 20, 30, 1]
  );
});

test("rotateY turns the right half away, and perspective draws it smaller", () => {
  const placement = placementOf("transform: perspective(200px) rotateY(60deg)");
  const matrix = placedMatrix({
    placement,
    size: SIZE
  });
  const [leftTop = [0, 0], rightTop = [0, 0], rightBottom = [0, 0]] = ([[0, 0], [SIZE.width, 0], [SIZE.width, SIZE.height]] as const).map(point => moved({
    matrix,
    point
  }));
  const [, rightTopY = 0] = rightTop;
  const [, rightBottomY = 0] = rightBottom;
  const [, leftTopY = 0] = leftTop;
  assert.ok(rightTopY > 0, "the far edge starts lower");
  assert.ok(leftTopY < 0, "the near edge starts higher");
  assert.ok(rightBottomY - rightTopY < SIZE.height, "the far edge is shorter");
});

test("a percentage is of the element's own size, whatever the function around it", () => {
  assert.deepEqual(
    rounded(
      listMatrix({
        steps: stepsOf("scale(2) translate(50%, 10%)"),
        size: SIZE
      })
    ), [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, 200, 20, 0, 1]
  );
});

test("rotate about an axis sets RotationAxis, in either order and by three numbers", () => {
  for (const [declarations, axis] of [["rotate: y 45deg", "0,1,0"], ["rotate: 45deg x", "1,0,0"], ["rotate: 1 -1 0.5 45deg", "1,-1,0.5"]] as const) {
    const result = lowered(declarations);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.setters, [["Rotation", "45"]]);
    assert.deepEqual(result.writes, [["rotation-axis", axis], ["origin", "50%,50%"]]);
  }

  assert.match(lowered("rotate: 1 2 45deg").errors.join(), /rotate: expected none, an angle in deg, or an axis/u);
});

test("a flip is an axis and an angle where a transition animates it, and a matrix where none does", () => {
  const flipped = lowered("transform: rotateY(180deg); transition: transform 600ms");
  assert.deepEqual(flipped.warnings, []);
  assert.deepEqual(flipped.setters, [["Rotation", "180"]]);
  assert.ok(flipped.writes.some(([target, value]) => target === "rotation-axis" && value === "0,1,0"));
  assert.deepEqual(lowered("transform: rotateY(180deg)").writes.map(([target]) => target), ["transform-matrix"]);
});

test("a transition over a list only a matrix can say warns, and says where perspective goes", () => {
  const { warnings } = lowered("transform: perspective(400px) rotateY(40deg); transition: transform 1s");
  assert.match(warnings.join(), /transition: transform animates only a list of translate, rotate and scale.*write perspective on the element around it/u);
});

test("transform-origin is a CenterPoint where a transition takes the transform apart, as it is without the transform", () => {
  for (const declarations of ["transform-origin: left; transition: transform 1s", "transform-origin: left; transition: transform 1s; transform: scale(1.2)"]) {
    assert.deepEqual(lowered(declarations).writes.filter(([target]) => target.includes("origin")), [["origin", "0%,50%"]]);
  }

  assert.deepEqual(lowered("transform-origin: left; transform: scale(1.2)").writes, [["render-origin", "0%,50%"]]);
});

test("two turns in a row are one about an axis between theirs", () => {
  const steps = implicitSteps(stepsOf("rotateX(30deg) rotateY(-20deg)"));
  assert.ok(steps?.rotate !== null && steps?.rotate !== undefined);
  assert.deepEqual(
    rounded(
      listMatrix({
        steps: [steps.rotate],
        size: SIZE
      })
    ), rounded(
      listMatrix({
        steps: stepsOf("rotateX(30deg) rotateY(-20deg)"),
        size: SIZE
      })
    )
  );
  assert.equal(implicitSteps(stepsOf("rotateY(200deg) rotateY(300deg)"))?.rotate?.degrees, 500);
  assert.equal(implicitSteps(stepsOf("scale(2) rotate(10deg)")), null);
});

test("perspective leaves the element's own plane where it is, about perspective-origin", () => {
  const placement = placementOf("perspective: 400px; perspective-origin: left top");
  assert.deepEqual(placement.perspective, {
    distance: 400,
    origin: "0%,0%"
  });
  const matrix = placedMatrix({
    placement,
    size: SIZE
  });
  assert.deepEqual(
    moved({
    matrix,
    point: [150, 80]
  }), [150, 80]
  );
});

test("a hidden back face takes every transform to the visual, with what eases it", () => {
  const { writes, errors } = lowered("backface-visibility: hidden; transform: rotateY(180deg); transition: transform 600ms ease-out");
  assert.deepEqual(errors, []);
  assert.deepEqual(writes.map(([target]) => target), ["visual-transform"]);
  const placement: unknown = JSON.parse(writes[0]?.[1] ?? "{}");
  assert.partialDeepStrictEqual(placement, {
    rotate: {
      degrees: 180
    },
    steps: [],
    transition: {
      durationMs: 600,
      delayMs: 0,
      easing: "ease-out"
    }
  });
});

test("none is the property at rest", () => {
  assert.deepEqual(lowered("translate: none").setters, []);
  assert.deepEqual(lowered("rotate: none; scale: none").setters, []);
  assert.deepEqual(lowered("perspective: none; backface-visibility: visible").writes, []);
});

test("what cannot be read is reported once, by its property", () => {
  assert.equal(lowered("translate: 50% wide").errors.length, 1);
  assert.match(lowered("perspective: 50%").errors.join(), /perspective: expected none or a distance in px/u);
  assert.match(lowered("backface-visibility: no").errors.join(), /backface-visibility: expected hidden or visible|backface-visibility: expected one of/u);
  assert.match(lowered("transform: spin(3deg) translateZ(4px)").errors.join(), /spin\(3deg\) is no transform function/u);
});

/** An element whose size and transition the test sets. */
function fakeElement({ width, height }: typeof SIZE) {
  const handlers = new Map<string, () => void>();
  const assigned: Record<string, unknown>[] = [];
  const values: Record<string, number | string> = {
    actualWidth: width,
    actualHeight: height,
    rotation: 0,
    translationTransition: "glide"
  };
  const native: Pick<WriteSeam, "assign" | "read" | "subscribe"> = {
    assign(_control, next) {
      assigned.push(next);
    },
    read: ({ property }) => values[property],
    subscribe(_control, event, handler) {
      handlers.set(event, handler);
      return () => handlers.delete(event);
    }
  };
  return {
    native,
    assigned,
    values,
    handlers
  };
}

function apply({ target, value, element }: {
  target: string;
  value: string;
  element: ReturnType<typeof fakeElement>;
}) {
  const handler = Object.entries(solidWrites(undefined)).find(([name]) => name === target)?.[1];
  assert.ok(handler !== undefined);
  return handler({
    control: {},
    value,
    native: Object.assign(Object.create(null), element.native),
    refreshText: () => undefined
  });
}

test("a translation in percent follows the size, and only a change of the rules glides", async () => {
  const element = fakeElement(SIZE);
  const value = lowered("translate: -100% 10%").writes[0]?.[1] ?? "";
  assert.ok(translationText.read(value) !== null);
  const undo = apply({
    target: SolidTarget.TRANSLATION,
    value,
    element
  });
  assert.deepEqual(element.assigned, [{
    translation: {
      x: -200,
      y: 10,
      z: 0
    }
  }]);
  element.assigned.length = 0;
  element.values["actualWidth"] = 300;
  element.handlers.get("SizeChanged")?.();
  await setTimeout(PLACED_MILLISECONDS);
  assert.deepEqual(element.assigned, [
    { translationTransition: null },
    {
      translation: {
        x: -300,
        y: 10,
        z: 0
      }
    },
    { translationTransition: "glide" }
  ]);
  undo?.();
  assert.equal(element.handlers.size, 0);
  assert.deepEqual(element.assigned.at(-1), {
    translation: {
      x: 0,
      y: 0,
      z: 0
    }
  });
});

test("a matrix goes back to none, and an axis stays for a turn that runs back", async () => {
  const element = fakeElement(SIZE);
  apply({
    target: SolidTarget.MATRIX,
    value: lowered("transform: translateZ(10px) skew(3deg)").writes[0]?.[1] ?? "",
    element
  })?.();
  const resting: unknown = element.assigned.at(-1)?.["transformMatrix"];
  assert.partialDeepStrictEqual(resting, {
    m11: IDENTITY[0],
    m43: 0
  });
  const turned = fakeElement(SIZE);
  apply({
    target: SolidTarget.AXIS,
    value: "0,1,0",
    element: turned
  })?.();
  await setTimeout(PLACED_MILLISECONDS);
  assert.equal(turned.assigned.length, 1);
});
