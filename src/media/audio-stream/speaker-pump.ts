import { speakerOptionsSchema } from "./options.ts";
import { fromPcm16, peakOf, spreadToChannels } from "./pcm.ts";
import { createResampler } from "./resampler.ts";
import { type AudioSession, sessionStateOf } from "./session.ts";
import type { SpeakerSink } from "./sources.ts";
import { createLevelMeter, type PumpTimer, SYSTEM_TIMER } from "./timer.ts";

const MILLISECONDS_PER_SECOND = 1000;
const PCM16_BYTES = 2;

/** A speaker playing mono 16-bit PCM written to it. */
export interface SpeakerStream {
  /**
   * Queues PCM to play.
   *
   * @returns false, and nothing queued, when it would pass `maxQueuedMilliseconds`.
   */
  write(pcm16: Uint8Array): boolean;

  /** Drops everything not yet heard, what the graph already holds included (barge-in). */
  flush(): void;

  /** Audio written and not yet played, the graph's own lead included. */
  readonly queuedMilliseconds: number;

  /** How often the queue ran dry while playing. */
  readonly underruns: number;

  /** Stops filling and frees the graph's input. */
  close(): void;
}

/** What `createSpeakerStream` takes. */
export interface SpeakerStreamOptions {
  readonly session: AudioSession;

  /** The rate of the PCM written; 24 000 by default. */
  readonly sampleRate?: number;

  /** How far ahead the graph is kept filled; 80 by default. */
  readonly leadMilliseconds?: number;

  /** The most audio the queue holds; 30 000 by default. */
  readonly maxQueuedMilliseconds?: number;

  /** How often the graph is filled; 10 by default. */
  readonly pollMilliseconds?: number;

  /** Called with the peak of what plays, 0 to 1, at most about 30 times a second. */
  readonly onlevel?: (peak: number) => void;

  /** Called when the queue runs dry while playing. */
  readonly onunderrun?: () => void;
}

/** What `startSpeakerPump` takes: the options, with the sink opened and a clock. */
export interface SpeakerPumpOptions extends Omit<SpeakerStreamOptions, "session"> {
  readonly sink: SpeakerSink;
  readonly timer?: PumpTimer;
}

/** Mono samples at the graph's rate, taken from the front. */
function createSampleQueue() {
  let chunks: Float32Array[] = [];
  let length = 0;
  return {
    get length() {
      return length;
    },
    push(samples: Float32Array) {
      chunks.push(samples);
      length += samples.length;
    },
    take(count: number) {
      const taken = new Float32Array(Math.min(count, length));
      let filled = 0;
      while (filled < taken.length) {
        const [head] = chunks;
        if (!head) {
          break;
        }

        const part = head.subarray(0, taken.length - filled);
        taken.set(part, filled);
        filled += part.length;
        const isUsedUp = part.length === head.length;
        chunks = isUsedUp ? chunks.slice(1) : [head.subarray(part.length), ...chunks.slice(1)];
      }

      length -= filled;
      return taken;
    },
    clear() {
      chunks = [];
      length = 0;
    }
  };
}

/**
 * Keeps a speaker sink filled `leadMilliseconds` ahead from a queue of
 * resampled PCM.
 *
 * @param options - The sink, the PCM format, the limits, the listeners and the clock.
 * @returns The running stream.
 */
export function startSpeakerPump(options: SpeakerPumpOptions) {
  const { sink, onlevel, onunderrun, timer = SYSTEM_TIMER } = options;
  const { sampleRate, leadMilliseconds, maxQueuedMilliseconds, pollMilliseconds } = speakerOptionsSchema.parse(options);
  const framesPerMillisecond = sink.sampleRate / MILLISECONDS_PER_SECOND;
  const leadFrames = Math.round(leadMilliseconds * framesPerMillisecond);
  const maxFrames = Math.round(maxQueuedMilliseconds * framesPerMillisecond);
  const resampler = createResampler({
    fromRate: sampleRate,
    toRate: sink.sampleRate
  });
  const meter = createLevelMeter({
    timer,
    onlevel
  });
  const queue = createSampleQueue();
  let isPlaying = false;
  let underruns = 0;

  function fill() {
    const needed = leadFrames - sink.queuedFrames();
    if (needed <= 0) {
      return;
    }

    const samples = queue.take(needed);
    if (samples.length === 0) {
      meter.add(0);

      if (isPlaying) {
        isPlaying = false;
        underruns++;
        onunderrun?.();
      }

      return;
    }

    meter.add(peakOf(samples));
    const interleaved = spreadToChannels({
      samples,
      channels: sink.channels
    });
    sink.addFrame(interleaved);
    isPlaying = true;
  }

  const polling = timer.repeat({
    milliseconds: pollMilliseconds,
    run: fill
  });
  let isOpen = true;
  const stream = {
    write(pcm16) {
      const incoming = Math.ceil(pcm16.byteLength / PCM16_BYTES * sink.sampleRate / sampleRate);
      const isFull = queue.length + incoming > maxFrames;
      const isRefused = !isOpen || isFull;
      if (isRefused) {
        return false;
      }

      queue.push(resampler.push(fromPcm16(pcm16)));
      return true;
    },
    flush() {
      queue.clear();
      resampler.reset();
      sink.discard();
      isPlaying = false;
    },
    get queuedMilliseconds() {
      return (queue.length + sink.queuedFrames()) / framesPerMillisecond;
    },
    get underruns() {
      return underruns;
    },
    close() {
      if (!isOpen) {
        return;
      }

      isOpen = false;
      polling.cancel();
      queue.clear();
      sink.close();
    }
  } satisfies SpeakerStream;
  return stream;
}

/**
 * Plays mono 16-bit PCM through a session's graph; the session closes it, or
 * `close()` does.
 *
 * @param options - The session, the PCM format, the limits and the listeners.
 * @returns The running stream.
 */
export async function createSpeakerStream(options: SpeakerStreamOptions) {
  const { backend, streams } = sessionStateOf(options.session);
  const sink = await backend.openSpeaker();
  const stream = startSpeakerPump({
    ...options,
    sink
  });
  const { close: closePump } = stream;
  function close() {
    streams.delete(close);
    closePump();
  }
  streams.add(close);
  return Object.assign(stream, { close }) satisfies SpeakerStream;
}
