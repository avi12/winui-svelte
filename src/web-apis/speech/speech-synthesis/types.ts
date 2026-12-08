/** The boundaries of an utterance. */
export const SpeechBoundaryKind = {
  WORD: "word",
  SENTENCE: "sentence",
  MARK: "mark"
} as const;

/** The boundaries of an utterance. */
type SpeechBoundaryKind = (typeof SpeechBoundaryKind)[keyof typeof SpeechBoundaryKind];

/** The `SpeechSynthesisErrorCode` values. */
export const SpeechSynthesisErrorCode = {
  CANCELED: "canceled",
  INTERRUPTED: "interrupted",
  AUDIO_BUSY: "audio-busy",
  AUDIO_HARDWARE: "audio-hardware",
  NETWORK: "network",
  SYNTHESIS_UNAVAILABLE: "synthesis-unavailable",
  SYNTHESIS_FAILED: "synthesis-failed",
  LANGUAGE_UNAVAILABLE: "language-unavailable",
  VOICE_UNAVAILABLE: "voice-unavailable",
  TEXT_TOO_LONG: "text-too-long",
  INVALID_ARGUMENT: "invalid-argument",
  NOT_ALLOWED: "not-allowed"
} as const;

/** One of the values of `SpeechSynthesisErrorCode`. */
export type SpeechSynthesisErrorCode = (typeof SpeechSynthesisErrorCode)[keyof typeof SpeechSynthesisErrorCode];

/** The gender a Windows voice has; WinUI-only. */
export type SpeechVoiceGender = "male" | "female";

/** How much silence Windows puts after punctuation or after an utterance. */
export type SpeechSilence = "default" | "minimal";

/** What Windows adds to a `SpeechSynthesisVoice`. */
export interface SpeechSynthesisVoiceExtras {
  /** The voice's gender. */
  readonly gender?: SpeechVoiceGender;

  /** The voice's description, such as `Microsoft David - English (United States)`. */
  readonly description?: string;
}

/** What Windows adds to a `SpeechSynthesisUtterance`; a browser ignores every member. */
export interface SpeechSynthesisUtteranceExtras {
  /**
   * Reads `text` as SSML (`<speak>...</speak>`). A `<bookmark>` raises a `mark` event only for a voice that
   * reports bookmarks; the Microsoft voices installed with Windows do not.
   */
  isSsml?: boolean;

  /** Silence after punctuation: Windows' `default`, or the `minimal` it offers. */
  punctuationSilence?: SpeechSilence;

  /** Silence after the utterance: Windows' `default`, or the `minimal` it offers. */
  appendedSilence?: SpeechSilence;
}

/** A voice Windows has, as the backend reports it. */
export interface SpeechVoiceInfo {
  readonly id: string;
  readonly name: string;
  readonly language: string;
  readonly isDefault: boolean;
  readonly isLocal: boolean;
  readonly gender: SpeechVoiceGender;
  readonly description: string;
}

/** One utterance as the backend is asked to speak it. */
export interface SpeechRequest {
  readonly text: string;
  readonly isSsml: boolean;
  readonly voiceId: string | undefined;
  readonly language: string;
  readonly rate: number;
  readonly pitch: number;
  readonly volume: number;
  readonly punctuationSilence: SpeechSilence;
  readonly appendedSilence: SpeechSilence;
}

/** A word, sentence or SSML bookmark the speech reached. */
export interface SpeechBoundary {
  readonly kind: typeof SpeechBoundaryKind.WORD | typeof SpeechBoundaryKind.SENTENCE | typeof SpeechBoundaryKind.MARK;
  readonly text: string;
}

/** What the backend tells about an utterance it speaks. */
export interface SpeechListener {
  onStart(): void;
  onBoundary(boundary: SpeechBoundary): void;
  onEnd(): void;
  onError(code: SpeechSynthesisErrorCode): void;
}

/** What the page can do to an utterance being spoken. */
export interface SpeechControl {
  pause(): void;
  resume(): void;
  cancel(): void;
}

/** What `speechSynthesis` speaks with: Windows' `SpeechSynthesizer` in the app, a fake in the tests. */
export interface SpeechSynthesisBackend {
  voices(): readonly SpeechVoiceInfo[];
  speak(options: {
    request: SpeechRequest;
    listener: SpeechListener;
  }): SpeechControl;
}
