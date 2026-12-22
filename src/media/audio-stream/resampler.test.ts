import assert from "node:assert/strict";
import { test } from "node:test";
import { createResampler } from "./resampler.ts";
import { frequencyOf, sine } from "./test-support/fakes.ts";

const TONE = 440;
const SECOND = 48_000;
const QUANTUM = 480;

function resampleInChunks({ fromRate, toRate, chunk }: {
  fromRate: number;
  toRate: number;
  chunk: number;
}) {
  const resampler = createResampler({
    fromRate,
    toRate
  });
  const input = sine({
    frequency: TONE,
    sampleRate: fromRate,
    count: fromRate
  });
  const parts: number[] = [];
  for (let start = 0; start < input.length; start += chunk) {
    parts.push(...resampler.push(input.subarray(start, start + chunk)));
  }

  return Float32Array.from(parts);
}

// The largest step between neighbours a sine of this frequency can take,
// with room for rounding; a click at a seam would be far larger
function largestStep({ samples, sampleRate }: {
  samples: Float32Array;
  sampleRate: number;
}) {
  let step = 0;
  for (let i = 1; i < samples.length; i++) {
    step = Math.max(step, Math.abs((samples[i] ?? 0) - (samples[i - 1] ?? 0)));
  }

  return step / (2 * Math.PI * TONE / sampleRate);
}

function assertClean({ output, sampleRate, minimumPeak }: {
  output: Float32Array;
  sampleRate: number;
  minimumPeak: number;
}) {
  const frequency = frequencyOf({
    samples: output,
    sampleRate
  });
  const step = largestStep({
    samples: output,
    sampleRate
  });
  const peak = Math.max(...output);
  assert.ok(Math.abs(output.length - sampleRate) <= 2, `length ${output.length}`);
  assert.ok(Math.abs(frequency - TONE) <= 1, `frequency ${frequency}`);
  assert.ok(peak > minimumPeak && peak <= 1, `peak ${peak}`);
  assert.ok(step <= 1.01, `step ${step}`);
}

test("shrinking 48 kHz to 16 kHz keeps the tone, its level and smooth seams", () => {
  const output = resampleInChunks({
    fromRate: SECOND,
    toRate: 16_000,
    chunk: QUANTUM
  });
  assertClean({
    output,
    sampleRate: 16_000,
    minimumPeak: 0.98
  });
});

test("growing 24 kHz to 48 kHz keeps the tone, its level and smooth seams", () => {
  const output = resampleInChunks({
    fromRate: 24_000,
    toRate: SECOND,
    chunk: 333
  });
  assertClean({
    output,
    sampleRate: SECOND,
    minimumPeak: 0.99
  });
});

test("the same rate passes through, reset forgets what was held, bad rates throw", () => {
  const same = createResampler({
    fromRate: SECOND,
    toRate: SECOND
  });
  const input = new Float32Array([0.5, -0.5]);
  assert.equal(same.push(input), input);
  const growing = createResampler({
    fromRate: 1,
    toRate: 2
  });
  assert.deepEqual([...growing.push(new Float32Array([0, 1]))], [0, 0.5]);
  growing.reset();
  assert.deepEqual([...growing.push(new Float32Array([1]))], []);
  assert.throws(() => createResampler({
    fromRate: 0,
    toRate: 1
  }), RangeError);
});
