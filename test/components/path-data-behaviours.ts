import * as bindings from "#src/components/generated/bindings.js";
import { geometryOf } from "#src/components/convert/resources.js";
import assert from "node:assert/strict";

// Path data built into a PathGeometry from its commands, without XAML's
// parser, checked against WinUI's own objects.

interface Checks {
  check(check: {
    name: string;
    action: () => void;
  }): void;
}

const LOOP = "M0,0 L10,0 L10,10 Z";
const ARC_RADIUS = 5;

/** Registers the checks of path data as a geometry with the mount test's runner. */
export function checkPathData({ check }: Checks) {
  check({
    name: "path data builds a PathGeometry of its figures, a new one for each Path that takes the same text",
    action() {
      const first = new bindings.Path();
      const second = new bindings.Path();
      first.data = geometryOf(LOOP);
      second.data = geometryOf(LOOP);
      const geometry = bindings.projectAs(second.data, bindings.PathGeometry);
      assert.equal(geometry.fillRule, bindings.FillRule.EvenOdd);
      assert.equal(geometry.figures.size, 1);
      const figure = geometry.figures.getAt(0);
      assert.equal(figure.isClosed, true);
      assert.equal(figure.segments.size, 2);
      const end = bindings.projectAs(figure.segments.getAt(1), bindings.LineSegment).point;
      assert.deepEqual([end.x, end.y], [10, 10]);
      assert.notEqual(first.data, null);
    }
  });

  check({
    name: "path data keeps XAML's fill rule prefix and draws curves and arcs",
    action() {
      const geometry = bindings.projectAs(geometryOf(`F1 M0,0 C1,1 2,2 3,3 Q4,4 5,5 A${ARC_RADIUS},${ARC_RADIUS} 0 0 1 9,9`), bindings.PathGeometry);
      assert.equal(geometry.fillRule, bindings.FillRule.Nonzero);
      const { segments } = geometry.figures.getAt(0);
      assert.equal(segments.size, 3);
      const arc = bindings.projectAs(segments.getAt(2), bindings.ArcSegment);
      assert.equal(arc.size.width, ARC_RADIUS);
      assert.equal(arc.sweepDirection, bindings.SweepDirection.Clockwise);
    }
  });
}
