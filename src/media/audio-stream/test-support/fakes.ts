import type { MicrophoneFrame, MicrophoneSource, SpeakerSink } from "#src/media/audio-stream/sources.js";
import type { PumpTimer } from "#src/media/audio-stream/timer.js";

// A clock the test moves by hand, and a graph's frame nodes as plain arrays

const GRAPH_RATE = 48_000;

/** A sine wave's samples. */
export function sine({ frequency, sampleRate, count, start = 0 }: {
  frequency: number;
  sampleRate: number;
  count: number;
  start?: number;
}) {
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    samples[i] = Math.sin(2 * Math.PI * frequency * (start + i) / sampleRate);
  }

  return samples;
}

/** The frequency of a wave, from how often it crosses zero going up. */
export function frequencyOf({ samples, sampleRate }: {
  samples: Float32Array;
  sampleRate: number;
}) {
  let crossings = 0;
  for (let i = 1; i < samples.length; i++) {
    const isRising = (samples[i - 1] ?? 0) < 0 && (samples[i] ?? 0) >= 0;
    if (isRising) {
      crossings++;
    }
  }

  return crossings * sampleRate / samples.length;
}

/** A clock that moves only when the test advances it, running every poll each time. */
export function fakeTimer() {
  let now = 0;
  const runs = new Set<{
    milliseconds: number;
    run: () => void;
  }>();
  const timer = {
    repeat(options) {
      const entry = { ...options };
      runs.add(entry);
      return {
        cancel() {
          runs.delete(entry);
        }
      };
    },
    now: () => now
  } satisfies PumpTimer;
  return {
    timer,
    get running() {
      return runs.size;
    },
    advance(milliseconds: number) {
      now += milliseconds;
      for (const entry of runs) {
        entry.run();
      }
    }
  };
}

/** A frame output node: the test pushes the frames it reads. */
export function fakeSource({ sampleRate = GRAPH_RATE, channels = 2 }: {
  sampleRate?: number;
  channels?: number;
} = {}) {
  const frames: MicrophoneFrame[] = [];
  const calls: string[] = [];
  const source = {
    sampleRate,
    channels,
    readFrame: () => frames.shift(),
    close: () => calls.push("close")
  } satisfies MicrophoneSource;
  return {
    source,
    frames,
    calls
  };
}

/** A frame input node that plays `framesPlayedPerTick` each time it is asked what it holds. */
export function fakeSink({ sampleRate = GRAPH_RATE, channels = 2, framesPlayedPerTick = 0 }: {
  sampleRate?: number;
  channels?: number;
  framesPlayedPerTick?: number;
} = {}) {
  const added: Float32Array[] = [];
  const calls: string[] = [];
  let queued = 0;
  const sink = {
    sampleRate,
    channels,
    queuedFrames() {
      queued = Math.max(0, queued - framesPlayedPerTick);
      return queued;
    },
    addFrame(samples) {
      added.push(samples);
      queued += samples.length / channels;
    },
    discard() {
      queued = 0;
      calls.push("discard");
    },
    close: () => calls.push("close")
  } satisfies SpeakerSink;
  return {
    sink,
    added,
    calls
  };
}
