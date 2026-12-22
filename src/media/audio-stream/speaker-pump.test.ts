import assert from "node:assert/strict";
import { test } from "node:test";
import { toPcm16 } from "./pcm.ts";
import { startSpeakerPump } from "./speaker-pump.ts";
import { fakeSink, fakeTimer, sine } from "./test-support/fakes.ts";

// The speaker pump over a stand-in graph and clock: 24 kHz mono PCM16 in,
// 48 kHz stereo frames out, kept 80 ms ahead

const LEAD_FRAMES = 3840;

function tone(milliseconds: number) {
  const wave = sine({
    frequency: 440,
    sampleRate: 24_000,
    count: 24 * milliseconds
  });
  return toPcm16(wave.map(sample => sample / 2));
}

function start({ framesPlayedPerTick = 0, maxQueuedMilliseconds }: {
  framesPlayedPerTick?: number;
  maxQueuedMilliseconds?: number;
} = {}) {
  const clock = fakeTimer();
  const graph = fakeSink({ framesPlayedPerTick });
  const levels: number[] = [];
  let underruns = 0;
  const stream = startSpeakerPump({
    sink: graph.sink,
    timer: clock.timer,
    onlevel: peak => levels.push(peak),
    onunderrun: () => underruns++,
    ...maxQueuedMilliseconds === undefined ? {} : { maxQueuedMilliseconds }
  });
  return {
    clock,
    graph,
    levels,
    stream,
    underruns: () => underruns
  };
}

test("written PCM is resampled to 48 kHz stereo and kept 80 ms ahead", () => {
  const run = start();
  assert.equal(run.stream.write(tone(100)), true);
  run.clock.advance(10);
  assert.equal(run.graph.added.length, 1);
  assert.equal(run.graph.added[0]?.length, LEAD_FRAMES * 2);
  run.clock.advance(10);
  assert.equal(run.graph.added.length, 1);
  assert.ok(Math.abs(run.stream.queuedMilliseconds - 100) <= 1);
  assert.ok(Math.abs((run.levels[0] ?? 0) - 0.5) < 0.01);
});

test("a write past maxQueuedMilliseconds is refused whole", () => {
  const run = start({ maxQueuedMilliseconds: 150 });
  assert.equal(run.stream.write(tone(100)), true);
  assert.equal(run.stream.write(tone(100)), false);
  assert.ok(Math.abs(run.stream.queuedMilliseconds - 100) <= 1);
});

test("flush drops the queue and what the graph holds", () => {
  const run = start();
  run.stream.write(tone(200));
  run.clock.advance(10);
  run.stream.flush();
  assert.deepEqual(run.graph.calls, ["discard"]);
  assert.equal(run.stream.queuedMilliseconds, 0);
});

test("running dry while playing is one underrun until audio comes again", () => {
  const run = start({ framesPlayedPerTick: LEAD_FRAMES });
  run.stream.write(tone(50));
  run.clock.advance(10);
  run.clock.advance(10);
  run.clock.advance(10);
  assert.equal(run.underruns(), 1);
  assert.equal(run.stream.underruns, 1);
  run.clock.advance(40);
  assert.equal(run.underruns(), 1);
  assert.equal(run.levels.at(-1), 0);
});

test("close stops filling, closes the sink and refuses writes", () => {
  const run = start();
  run.stream.close();
  run.stream.close();
  assert.equal(run.clock.running, 0);
  assert.deepEqual(run.graph.calls, ["close"]);
  assert.equal(run.stream.write(tone(10)), false);
});
