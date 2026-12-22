import { frameOfSamples, readFrameSamples } from "./frame-bytes.ts";
import type { MicrophoneSource, SpeakerSink } from "./sources.ts";
import type { AudioFrameInputNode } from "#winui/windows/media/audio/AudioFrameInputNode";
import type { AudioFrameOutputNode } from "#winui/windows/media/audio/AudioFrameOutputNode";

// The graph's frame nodes as a pump's source and sink: the only code that
// reads or writes the graph, and the loopback test's way in too

// A TimeSpan counts 100-nanosecond ticks
const TICKS_PER_SECOND = 10_000_000;

/** A graph's sample format. */
export interface GraphFormat {
  readonly sampleRate: number;
  readonly channels: number;
}

/**
 * A frame output node as a microphone source. A frame that starts later than
 * the last one ended is a gap the graph skipped: its length is reported as
 * silence, so the stream stays continuous in time.
 *
 * @param options - `node`: the tap; `format`: the graph's; `onclose`: frees what feeds it.
 * @returns The source.
 */
export function frameOutputSource({ node, format, onclose }: {
  readonly node: AudioFrameOutputNode;
  readonly format: GraphFormat;
  readonly onclose: () => void;
}) {
  let expectedTicks: bigint | undefined;
  const source = {
    ...format,
    readFrame() {
      const frame = node.getFrame();
      const start = frame.relativeTime?.duration;
      const length = frame.duration?.duration;
      const samples = readFrameSamples(frame);
      if (samples.length === 0) {
        return undefined;
      }

      const gapTicks = start === undefined || expectedTicks === undefined ? 0n : start - expectedTicks;
      expectedTicks = start === undefined || length === undefined ? undefined : start + length;
      const silenceBefore = gapTicks > 0n ? Math.round(Number(gapTicks) * format.sampleRate / TICKS_PER_SECOND) : 0;
      return {
        samples,
        silenceBefore
      };
    },
    close() {
      node.stop();
      node.close();
      onclose();
    }
  } satisfies MicrophoneSource;
  return source;
}

/**
 * A frame input node as a speaker sink.
 *
 * @param options - `node`: the input, already connected; `format`: the graph's.
 * @returns The sink.
 */
export function frameInputSink({ node, format }: {
  readonly node: AudioFrameInputNode;
  readonly format: GraphFormat;
}) {
  const sink = {
    ...format,
    queuedFrames: () => Number(node.queuedSampleCount),
    // The graph reads the frame after this returns, so it is left to the
    // graph to free, never closed here
    addFrame(samples) {
      node.addFrame(frameOfSamples(samples));
    },
    discard() {
      node.discardQueuedFrames();
    },
    close() {
      node.stop();
      node.close();
    }
  } satisfies SpeakerSink;
  return sink;
}
