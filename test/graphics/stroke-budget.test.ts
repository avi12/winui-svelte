import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { cpus, release } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { z } from "zod";

// The draw budget of a freehand stroke (examples/stroke-budget), with no
// pointer: a synthetic stroke is replayed into each renderer, with and without
// a glow, at 50, 200 and 500 points arriving every 8 ms (a 125 Hz mouse) and
// every 1 ms (a 1000 Hz one), in a window covering the primary display. Every
// run is saved under .verify/stroke-budget and printed as a table row. The
// test checks that the report is complete, never the threshold: a number from
// an unknown machine would flake; a person reads the table against it (API.md,
// "Drawing a freehand stroke"). Skipped where the Windows App SDK was not restored.

const TIMEOUT_MILLISECONDS = 590_000;
const RUN_MILLISECONDS = 60_000;
const RENDERERS = ["polyline-set", "polyline-append", "path-data", "canvas", "canvas-all"];
const POINT_COUNTS = [50, 200, 500];
const POINT_MILLISECONDS = [8, 1];
const RESULT_FOLDER = path.join(import.meta.dirname, "..", "..", ".verify", "stroke-budget");
const DECIMALS = 2;

const summarySchema = z.object({
  p50: z.number(),
  p95: z.number(),
  p99: z.number(),
  max: z.number()
});

const runSchema = z.object({
  renderer: z.string(),
  points: z.number(),
  droppedFrames: z.number(),
  updateMs: summarySchema,
  frameMs: summarySchema,
  callCount: summarySchema
});

function cell(summary: z.infer<typeof summarySchema>) {
  return [summary.p50, summary.p95, summary.p99, summary.max].map(value => value.toFixed(DECIMALS)).join(" / ");
}

// Every renderer, with and without the glow, by point count and point interval.
const CASES = RENDERERS.flatMap(renderer => [false, true].flatMap(isGlowing => POINT_COUNTS.flatMap(points => POINT_MILLISECONDS.map(pointMs => ({
  renderer,
  isGlowing,
  points,
  pointMs
})))));

test("each stroke renderer reports p50, p95, p99 and max of its update time and frame interval", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/stroke-budget/main.ts" });
  const runs: object[] = [];
  try {
    const covered = await example.ask({
      command: {
        cmd: "cover"
      },
      kind: "cover"
    });
    for (const { renderer, isGlowing, points, pointMs } of CASES) {
      const reported = await example.ask({
        command: {
          cmd: "run",
          renderer,
          glow: isGlowing,
          points,
          pointMs
        },
        kind: "run",
        timeoutMilliseconds: RUN_MILLISECONDS
      });
      runs.push(reported);
      const run = runSchema.parse(reported);
      const glow = isGlowing ? " + glow" : "";
      console.log(`${renderer}${glow} N=${points} @${pointMs}ms | update ${cell(run.updateMs)} | frame ${cell(run.frameMs)} | dropped ${run.droppedFrames} | calls p95 ${run.callCount.p95}`);
    }

    mkdirSync(RESULT_FOLDER, { recursive: true });
    const stamp = new Date().toISOString().replaceAll(":", "-");
    writeFileSync(
      path.join(RESULT_FOLDER, `${stamp}.json`), JSON.stringify({
        machine: {
          cpu: cpus()[0]?.model ?? "",
          windows: release(),
          node: process.version,
          scale: covered["scale"]
        },
        runs
      }, null, 2)
    );
    assert.equal(runs.length, CASES.length, "every case reported every percentile");
    assert.equal(await example.stop(), true);
  } catch (error) {
    example.kill();
    throw error;
  }
});
