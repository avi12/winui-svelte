// A streaming resampler for one channel, the port of the Gemini Live C#
// engine's: a box average when the rate shrinks (each output sample is the
// mean of the input it covers, weighted by how much of each input sample it
// covers), linear interpolation when it grows. It keeps the input it has not
// used yet and its fractional position, so chunk seams join without a click.

/** A resampler fed one chunk at a time. */
interface Resampler {
  /** Resamples the next chunk; the output may be a sample shorter or longer than the exact ratio. */
  push(input: Float32Array): Float32Array;

  /** Forgets the input held back, as when a queue is flushed. */
  reset(): void;
}

function concatenated({ head, tail }: {
  head: Float32Array;
  tail: Float32Array;
}) {
  if (head.length === 0) {
    return tail;
  }

  const joined = new Float32Array(head.length + tail.length);
  joined.set(head);
  joined.set(tail, head.length);
  return joined;
}

// The mean of the samples over [start, end), each weighted by its overlap
function boxAverage({ samples, start, end }: {
  samples: Float32Array;
  start: number;
  end: number;
}) {
  let sum = 0;
  for (let i = Math.floor(start); i < end; i++) {
    const overlap = Math.min(end, i + 1) - Math.max(start, i);
    sum += (samples[i] ?? 0) * overlap;
  }

  return sum / (end - start);
}

/**
 * Makes a streaming resampler from one rate to another.
 *
 * @param options - `fromRate` and `toRate` in samples a second.
 * @returns The resampler; the same rate passes the input through.
 * @throws {RangeError} when a rate is not positive.
 */
export function createResampler({ fromRate, toRate }: {
  readonly fromRate: number;
  readonly toRate: number;
}) {
  const isValid = fromRate > 0 && toRate > 0;
  if (!isValid) {
    throw new RangeError(`Rates must be positive: ${fromRate} to ${toRate}`);
  }

  const step = fromRate / toRate;
  const isShrinking = step > 1;
  let held = new Float32Array(0);
  let position = 0;

  const resampler = {
    push(input) {
      if (step === 1) {
        return input;
      }

      const samples = concatenated({
        head: held,
        tail: input
      });
      const output = new Float32Array(Math.ceil(samples.length / step) + 1);
      let count = 0;
      if (isShrinking) {
        while (position + step <= samples.length) {
          output[count++] = boxAverage({
            samples,
            start: position,
            end: position + step
          });
          position += step;
        }
      } else {
        while (Math.floor(position) + 1 < samples.length) {
          const index = Math.floor(position);
          const fraction = position - index;
          output[count++] = (samples[index] ?? 0) * (1 - fraction) + (samples[index + 1] ?? 0) * fraction;
          position += step;
        }
      }

      const used = Math.floor(position);
      held = samples.slice(used);
      position -= used;
      return output.subarray(0, count);
    },
    reset() {
      held = new Float32Array(0);
      position = 0;
    }
  } satisfies Resampler;
  return resampler;
}
