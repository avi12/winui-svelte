// The sample conversions both pumps share: float samples in -1 to 1, as the
// audio graph holds them, and 16-bit little-endian PCM, as a socket sends it.

const PCM16_BYTES = 2;
const PCM16_MAX = 32_767;
const PCM16_MIN = -32_768;

/**
 * Packs float samples as 16-bit little-endian PCM, clipping what is past full scale.
 *
 * @param samples - Mono samples in -1 to 1.
 * @returns Two bytes a sample.
 */
export function toPcm16(samples: Float32Array) {
  const bytes = new Uint8Array(samples.length * PCM16_BYTES);
  const view = new DataView(bytes.buffer);
  for (const [i, sample] of samples.entries()) {
    const scaled = Math.round(sample * PCM16_MAX);
    view.setInt16(i * PCM16_BYTES, Math.min(PCM16_MAX, Math.max(PCM16_MIN, scaled)), true);
  }

  return bytes;
}

/**
 * Reads 16-bit little-endian PCM as float samples; an odd last byte is ignored.
 *
 * @param bytes - The PCM.
 * @returns Samples in -1 to 1.
 */
export function fromPcm16(bytes: Uint8Array) {
  const count = Math.floor(bytes.byteLength / PCM16_BYTES);
  const view = new DataView(bytes.buffer, bytes.byteOffset, count * PCM16_BYTES);
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    samples[i] = view.getInt16(i * PCM16_BYTES, true) / PCM16_MAX;
  }

  return samples;
}

/**
 * The average of each interleaved frame's channels.
 *
 * @param options - `samples`: interleaved; `channels`: how many a frame has.
 * @returns One sample a frame.
 */
export function mixToMono({ samples, channels }: {
  readonly samples: Float32Array;
  readonly channels: number;
}) {
  if (channels === 1) {
    return samples;
  }

  const frames = Math.floor(samples.length / channels);
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let j = 0; j < channels; j++) {
      sum += samples[i * channels + j] ?? 0;
    }

    mono[i] = sum / channels;
  }

  return mono;
}

/**
 * Copies each mono sample to every channel of an interleaved frame.
 *
 * @param options - `samples`: mono; `channels`: how many a frame has.
 * @returns Interleaved samples.
 */
export function spreadToChannels({ samples, channels }: {
  readonly samples: Float32Array;
  readonly channels: number;
}) {
  if (channels === 1) {
    return samples;
  }

  const interleaved = new Float32Array(samples.length * channels);
  for (const [i, sample] of samples.entries()) {
    interleaved.fill(sample, i * channels, (i + 1) * channels);
  }

  return interleaved;
}

/**
 * The largest magnitude among the samples.
 *
 * @param samples - Samples in -1 to 1.
 * @returns 0 to 1 (more when the samples clip); 0 for none.
 */
export function peakOf(samples: Float32Array) {
  let peak = 0;
  for (const sample of samples) {
    peak = Math.max(peak, Math.abs(sample));
  }

  return peak;
}
