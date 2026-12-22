import type { AudioSessionBackend } from "./sources.ts";

/** One audio graph the microphone and speaker streams share, which is what turns echo cancellation on. */
export interface AudioSession {
  /** The graph's rate in samples a second (48 000 on most devices). */
  readonly sampleRate: number;
  readonly channels: number;
  readonly samplesPerQuantum: number;

  /** Closes every stream of the session, then the graph. */
  close(): Promise<void>;
}

interface SessionState {
  readonly backend: AudioSessionBackend;
  readonly streams: Set<() => void>;
}

const states = new WeakMap<AudioSession, SessionState>();

/**
 * Wraps a backend as a session.
 *
 * @param backend - The graph.
 * @returns The session.
 */
export function sessionOf(backend: AudioSessionBackend) {
  const streams = new Set<() => void>();
  const session = {
    sampleRate: backend.sampleRate,
    channels: backend.channels,
    samplesPerQuantum: backend.samplesPerQuantum,
    close() {
      for (const close of Array.from(streams)) {
        close();
      }

      backend.close();
      return Promise.resolve();
    }
  } satisfies AudioSession;
  states.set(session, {
    backend,
    streams
  });
  return session;
}

/**
 * The backend of a session, and the way to have the session close a stream.
 *
 * @param session - A session `createAudioSession` made.
 * @returns Its state.
 * @throws {TypeError} for anything else.
 */
export function sessionStateOf(session: AudioSession) {
  const state = states.get(session);
  if (!state) {
    throw new TypeError("Not an audio session: make one with createAudioSession()");
  }

  return state;
}
