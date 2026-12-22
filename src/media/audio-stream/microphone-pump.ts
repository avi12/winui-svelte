import { microphoneOptionsSchema } from "./options.ts";
import { mixToMono, peakOf, toPcm16 } from "./pcm.ts";
import { createResampler } from "./resampler.ts";
import { type AudioSession, sessionStateOf } from "./session.ts";
import type { MicrophoneSource } from "./sources.ts";
import { createLevelMeter, type PumpTimer, SYSTEM_TIMER } from "./timer.ts";

const MILLISECONDS_PER_SECOND = 1000;

/** How a microphone stream has fared. */
export interface MicrophoneStats {
  /** Chunks dropped, oldest first, because more piled up in one poll than the queue holds. */
  readonly droppedChunks: number;
  readonly polls: number;

  /** Gaps the graph left between frames, filled with silence so the stream stays continuous in time. */
  readonly gaps: number;
}

/** A microphone delivering mono 16-bit PCM in whole chunks. */
export interface MicrophoneStream {
  /** While true, each chunk is silence of the same size and the level is 0. */
  isMuted: boolean;
  readonly stats: MicrophoneStats;

  /** Stops polling and frees the device input. */
  close(): void;
}

/** What `createMicrophoneStream` takes. */
export interface MicrophoneStreamOptions {
  readonly session: AudioSession;

  /** A `DeviceInformation` id, as `audioDevices` lists it; the default microphone when left out. */
  readonly deviceId?: string;

  /** The chunks' rate; 16 000 by default. */
  readonly sampleRate?: number;

  /** Each chunk's length; 40 by default (640 samples at 16 kHz). */
  readonly chunkMilliseconds?: number;

  /** How often the graph is read; 10 by default. */
  readonly pollMilliseconds?: number;

  /** The most chunks one poll delivers; older ones are dropped and counted. 25 by default. */
  readonly maxQueuedChunks?: number;

  /** Called with each chunk, 16-bit little-endian mono PCM. */
  readonly onchunk: (pcm16: Uint8Array) => void;

  /** Called with the peak, 0 to 1, at most about 30 times a second. */
  readonly onlevel?: (peak: number) => void;
}

/** What `startMicrophonePump` takes: the options, with the source opened and a clock. */
export interface MicrophonePumpOptions extends Omit<MicrophoneStreamOptions, "session" | "deviceId"> {
  readonly source: MicrophoneSource;
  readonly timer?: PumpTimer;
}

function joined({ head, tail }: {
  head: Float32Array;
  tail: Float32Array;
}) {
  const all = new Float32Array(head.length + tail.length);
  all.set(head);
  all.set(tail, head.length);
  return all;
}

/**
 * Polls a microphone source: each frame is mixed to mono, measured, silenced
 * when muted, resampled and cut into whole chunks of PCM.
 *
 * @param options - The source, the chunk format, the listeners and the clock.
 * @returns The running stream.
 */
export function startMicrophonePump(options: MicrophonePumpOptions) {
  const { source, onchunk, onlevel, timer = SYSTEM_TIMER } = options;
  const { sampleRate, chunkMilliseconds, pollMilliseconds, maxQueuedChunks } = microphoneOptionsSchema.parse(options);
  const chunkSamples = Math.round(sampleRate * chunkMilliseconds / MILLISECONDS_PER_SECOND);
  const resampler = createResampler({
    fromRate: source.sampleRate,
    toRate: sampleRate
  });
  const meter = createLevelMeter({
    timer,
    onlevel
  });
  const stats = {
    droppedChunks: 0,
    polls: 0,
    gaps: 0
  };
  let pending = new Float32Array(0);
  let isMuted = false;

  function deliver() {
    const ready = Math.floor(pending.length / chunkSamples);
    const dropped = Math.max(0, ready - maxQueuedChunks);
    stats.droppedChunks += dropped;
    let offset = dropped * chunkSamples;
    while (offset + chunkSamples <= pending.length) {
      onchunk(toPcm16(pending.subarray(offset, offset + chunkSamples)));
      offset += chunkSamples;
    }

    pending = pending.slice(offset);
  }

  function poll() {
    stats.polls++;
    const frame = source.readFrame();
    if (!frame) {
      return;
    }

    if (frame.silenceBefore > 0) {
      stats.gaps++;
    }

    const mono = mixToMono({
      samples: frame.samples,
      channels: source.channels
    });
    const heard = joined({
      head: new Float32Array(frame.silenceBefore),
      tail: isMuted ? new Float32Array(mono.length) : mono
    });
    meter.add(isMuted ? 0 : peakOf(mono));
    pending = joined({
      head: pending,
      tail: resampler.push(heard)
    });
    deliver();
  }

  const polling = timer.repeat({
    milliseconds: pollMilliseconds,
    run: poll
  });
  let isOpen = true;
  const stream = {
    get isMuted() {
      return isMuted;
    },
    set isMuted(value) {
      isMuted = value;
    },
    get stats() {
      return { ...stats } satisfies MicrophoneStats;
    },
    close() {
      if (!isOpen) {
        return;
      }

      isOpen = false;
      polling.cancel();
      source.close();
    }
  } satisfies MicrophoneStream;
  return stream;
}

/**
 * Streams a microphone through a session's graph as mono 16-bit PCM in whole
 * chunks; the session closes it, or `close()` does.
 *
 * @param options - The session, the device, the chunk format and the listeners.
 * @returns The running stream.
 * @throws {MicrophoneAccessDeniedError} when the Windows microphone switch is off.
 */
export async function createMicrophoneStream(options: MicrophoneStreamOptions) {
  const { backend, streams } = sessionStateOf(options.session);
  const { deviceId } = microphoneOptionsSchema.parse(options);
  const source = await backend.openMicrophone({ deviceId });
  const stream = startMicrophonePump({
    ...options,
    source
  });
  const { close: closePump } = stream;
  function close() {
    streams.delete(close);
    closePump();
  }
  streams.add(close);
  return Object.assign(stream, { close }) satisfies MicrophoneStream;
}
