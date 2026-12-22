import assert from "node:assert/strict";
import { test } from "node:test";
import { startMicrophonePump } from "./microphone-pump.ts";
import { fakeSource, fakeTimer, sine } from "./test-support/fakes.ts";

// The microphone pump over a stand-in graph and clock: 48 kHz stereo frames
// of 10 ms in, 16 kHz mono PCM16 chunks of 40 ms out

const QUANTUM_FRAMES = 480;
const CHUNK_BYTES = 640 * 2;

function stereoQuantum(amplitude: number) {
  const mono = sine({
    frequency: 440,
    sampleRate: 48_000,
    count: QUANTUM_FRAMES
  });
  const stereo = new Float32Array(QUANTUM_FRAMES * 2);
  for (const [i, sample] of mono.entries()) {
    stereo[i * 2] = sample * amplitude;
    stereo[i * 2 + 1] = sample * amplitude;
  }

  return {
    samples: stereo,
    silenceBefore: 0
  };
}

function start(options: { maxQueuedChunks?: number } = {}) {
  const clock = fakeTimer();
  const graph = fakeSource();
  const chunks: Uint8Array[] = [];
  const levels: number[] = [];
  const stream = startMicrophonePump({
    source: graph.source,
    timer: clock.timer,
    onchunk: chunk => chunks.push(chunk),
    onlevel: peak => levels.push(peak),
    ...options
  });
  return {
    clock,
    graph,
    chunks,
    levels,
    stream
  };
}

test("100 ms of 48 kHz stereo becomes two whole 40 ms chunks of 640 samples", () => {
  const run = start();
  for (let i = 0; i < 10; i++) {
    run.graph.frames.push(stereoQuantum(0.5));
    run.clock.advance(10);
  }

  assert.equal(run.chunks.length, 2);
  assert.ok(run.chunks.every(chunk => chunk.byteLength === CHUNK_BYTES));
  assert.equal(run.stream.stats.polls, 10);
  assert.ok(run.levels.length > 0 && run.levels.length <= 4, `levels ${run.levels.length}`);
  assert.ok(Math.abs((run.levels[0] ?? 0) - 0.5) < 0.01);
});

test("muted, each chunk is silence of the same size and the level is 0", () => {
  const run = start();
  run.stream.isMuted = true;
  for (let i = 0; i < 4; i++) {
    run.graph.frames.push(stereoQuantum(1));
    run.clock.advance(10);
  }

  assert.equal(run.chunks.length, 1);
  assert.equal(run.chunks[0]?.byteLength, CHUNK_BYTES);
  assert.ok(run.chunks[0]?.every(byte => byte === 0));
  assert.ok(run.levels.every(level => level === 0));
});

test("a gap is counted and filled with silence, so time stays continuous", () => {
  const run = start();
  run.graph.frames.push({
    samples: new Float32Array(0),
    silenceBefore: QUANTUM_FRAMES * 4
  });
  run.clock.advance(10);
  assert.equal(run.stream.stats.gaps, 1);
  assert.equal(run.chunks.length, 1);
});

test("more chunks in one poll than the queue holds drops the oldest and counts them", () => {
  const run = start({ maxQueuedChunks: 1 });
  const late = stereoQuantum(0.5);
  const long = new Float32Array(late.samples.length * 20);
  for (let i = 0; i < 20; i++) {
    long.set(late.samples, i * late.samples.length);
  }

  run.graph.frames.push({
    samples: long,
    silenceBefore: 0
  });
  run.clock.advance(10);
  assert.equal(run.chunks.length, 1);
  assert.equal(run.stream.stats.droppedChunks, 4);
});

test("close stops polling and closes the source once", () => {
  const run = start();
  run.stream.close();
  run.stream.close();
  assert.equal(run.clock.running, 0);
  assert.deepEqual(run.graph.calls, ["close"]);
});
