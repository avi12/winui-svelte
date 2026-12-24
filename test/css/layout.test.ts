import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { z } from "zod";

// test/css-layout in a real WinUI window, off screen and never activated: auto
// margins, content sizes, the clip of an overflow, grid areas and flow, reversed
// flex containers and anchors, all written in a <style> and read back from where
// WinUI put each element. Skipped where the Windows App SDK was not restored.

const TIMEOUT_MILLISECONDS = 300_000;
const SETTLE_MILLISECONDS = 500;

const boundsSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  opacity: z.number().optional()
});
const measuresSchema = z.record(z.string(), boundsSchema.nullable());

let example: ExampleProcess | null = null;

function running() {
  assert.ok(example !== null);
  return example;
}

async function measure() {
  const report = await running().ask({
    command: {
      cmd: "measure"
    },
    kind: "measures"
  });
  return measuresSchema.parse(report["measures"]);
}

// Where things are once a step has been laid out.
async function settled(step: string) {
  running().send({
    cmd: "step",
    step
  });
  await measure();
  await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
  return measure();
}

function place({ measures, name }: {
  measures: z.infer<typeof measuresSchema>;
  name: string;
}) {
  const bounds = boundsSchema.parse(measures[name]);
  return [bounds.x, bounds.y, bounds.width, bounds.height].map(Math.round);
}

describe("layout from a <style>, in a window", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, () => {
  before(() => {
    example = ExampleProcess.start({ entry: "test/css-layout/main.ts" });
  });
  after(() => {
    example?.kill();
  });

  test("auto margins, content sizes and stretch are where CSS puts them", async () => {
    const measures = await settled("start");
    assert.deepEqual(
      place({
      measures,
      name: "cell/middle"
    }), [75, 20, 50, 20]
    );
    assert.deepEqual(
      place({
      measures,
      name: "cell/pushed"
    }), [150, 4, 50, 20]
    );
    assert.deepEqual(
      place({
      measures,
      name: "cell/filled"
    }), [0, 25, 200, 10], "stretch fills over an alignment"
    );
    assert.deepEqual(
      place({
      measures,
      name: "cell/wide"
    }), [-50, 25, 300, 10], "WinUI centers what is bigger than its cell, as unsafe asks"
    );
    assert.deepEqual(
      place({
      measures,
      name: "canvas/centered"
    }), [80, 20, 40, 20]
    );
    const [, , fitWidth = 0] = place({
      measures,
      name: "cell/fit"
    });
    assert.ok(fitWidth > 0 && fitWidth < 60, `fit-content is ${fitWidth} wide`);
    const [, , , leastHeight] = place({
      measures,
      name: "cell/least"
    });
    assert.equal(leastHeight, 45, "a minimum of the content lets a height grow");
  });

  test("a hidden overflow is clipped at the padding box, and follows the size", async () => {
    const first = await settled("start");
    assert.deepEqual(first["clip"], {
      x: 2,
      y: 2,
      width: 76,
      height: 16
    });
    const grown = await settled("grown");
    assert.deepEqual(grown["clip"], {
      x: 2,
      y: 2,
      width: 76,
      height: 26
    });
  });

  test("grid areas, the flow and the space around tracks are rows and columns", async () => {
    const measures = await settled("start");
    const places = Object.fromEntries(
      ["page/head", "page/side", "page/main", "flow/first", "flow/second", "flow/third", "spaced/first", "spaced/last"]
        .map(name => [name, place({
          measures,
          name
        })])
    );
    assert.deepEqual(places, {
      "page/head": [0, 0, 200, 20],
      "page/side": [0, 20, 50, 40],
      "page/main": [50, 20, 150, 40],
      "flow/first": [0, 0, 100, 15],
      "flow/second": [0, 15, 200, 15],
      "flow/third": [0, 30, 100, 15],
      "spaced/first": [0, 15, 30, 10],
      "spaced/last": [170, 15, 30, 10]
    });
  });

  test("a flow of an {#each} is filled by the window, again as a child comes", async () => {
    function cards({ measures, names }: {
      measures: z.infer<typeof measuresSchema>;
      names: readonly string[];
    }) {
      return names.map(name => place({
        measures,
        name: `cards/${name}`
      }));
    }
    assert.deepEqual(
      cards({
      measures: await settled("start"),
      names: ["one", "two", "three", "last"]
    }), [[0, 0, 100, 10], [100, 0, 100, 10], [0, 10, 100, 20], [0, 30, 200, 10]]
    );
    assert.deepEqual(
      cards({
      measures: await settled("grown"),
      names: ["zero", "one", "two", "three", "last"]
    }), [[0, 0, 100, 10], [100, 0, 100, 10], [0, 10, 100, 20], [100, 10, 100, 20], [0, 30, 200, 10]]
    );
  });

  test("repeat(auto-fill) has as many columns as fit, counted again with the width", async () => {
    const names = ["banner", "one", "two", "three"];
    const wide = await settled("start");
    assert.deepEqual(
      names.map(name => place({
      measures: wide,
      name: `fitted/${name}`
    })), [[0, 0, 200, 10], [0, 10, 60, 10], [70, 10, 60, 10], [140, 10, 60, 10]]
    );
    const narrow = await settled("grown");
    assert.deepEqual(
      names.map(name => place({
      measures: narrow,
      name: `fitted/${name}`
    })), [[0, 0, 130, 10], [0, 10, 60, 10], [70, 10, 60, 10], [0, 20, 60, 10]]
    );
  });

  test("a reversed row starts at the far edge, and an auto margin takes the free space", async () => {
    const measures = await settled("start");
    const places = ["bar/first", "bar/second", "split/first", "split/second"].map(name => place({
      measures,
      name
    })[0]);
    assert.deepEqual(places, [160, 120, 0, 160]);
  });

  test("an anchored element follows its anchor, turns around where it does not fit, and goes with it", async () => {
    const start = await settled("start");
    assert.deepEqual(
      place({
      measures: start,
      name: "stage/tip"
    }), [110, 66, 60, 30]
    );
    assert.deepEqual(
      place({
      measures: start,
      name: "stage/ring"
    }), [98, 38, 84, 24], "anchor-size() with a margin around it"
    );
    assert.deepEqual(
      place({
      measures: start,
      name: "stage/note"
    }), [80, 40, 20, 10], "right holds the anchor's left edge"
    );
    const low = await settled("low");
    assert.deepEqual(
      place({
      measures: low,
      name: "stage/tip"
    }), [110, 54, 60, 30], "flip-block puts it above, its margin with it"
    );
    const scrolled = await settled("scrolled");
    assert.deepEqual(
      place({
      measures: scrolled,
      name: "stage/tip"
    }), [110, 36, 60, 30]
    );
    const gone = await settled("gone");
    assert.equal(boundsSchema.parse(gone["stage/tip"]).opacity, 0, "the anchor is scrolled out of view");
    const back = await settled("start");
    assert.equal(boundsSchema.parse(back["stage/tip"]).opacity, 1);
  });

  test("anchor-scope keeps a repeated name to its own row, and a @position-try is a place of its own", async () => {
    const measures = await settled("start");
    for (const name of ["first/label", "second/label"]) {
      assert.deepEqual(
        place({
        measures,
        name
      }), [19, 5, 20, 10], name
      );
    }
  });
});
