// What the pumps read from and write to: the audio graph's frame nodes on
// Windows, a fake in the tests

/** One frame read from the graph: interleaved samples, and the silence a gap before it stands for. */
export interface MicrophoneFrame {
  readonly samples: Float32Array;

  /** Frames (one sample a channel) the graph skipped before this one, filled with silence. */
  readonly silenceBefore: number;
}

/** Where a microphone pump reads the graph's input. */
export interface MicrophoneSource {
  readonly sampleRate: number;
  readonly channels: number;

  /** Everything captured since the last read, or `undefined` when nothing is. */
  readFrame(): MicrophoneFrame | undefined;
  close(): void;
}

/** Where a speaker pump writes the graph's output. */
export interface SpeakerSink {
  readonly sampleRate: number;
  readonly channels: number;

  /** Frames queued and not yet played. */
  queuedFrames(): number;

  /** Queues interleaved samples. */
  addFrame(samples: Float32Array): void;

  /** Drops what is queued and not yet played. */
  discard(): void;
  close(): void;
}

/** What a session builds its streams on: one audio graph. */
export interface AudioSessionBackend {
  readonly sampleRate: number;
  readonly channels: number;
  readonly samplesPerQuantum: number;
  openMicrophone(options: { readonly deviceId: string | undefined }): Promise<MicrophoneSource>;
  openSpeaker(): Promise<SpeakerSink>;
  close(): void;
}
