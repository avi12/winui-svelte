import type { PermissionStateName } from "#src/web-apis/system/permissions.js";

/** The `SpeechRecognitionErrorCode` values. */
export const SpeechRecognitionErrorCode = {
  NO_SPEECH: "no-speech",
  ABORTED: "aborted",
  AUDIO_CAPTURE: "audio-capture",
  NETWORK: "network",
  NOT_ALLOWED: "not-allowed",
  SERVICE_NOT_ALLOWED: "service-not-allowed",
  BAD_GRAMMAR: "bad-grammar",
  LANGUAGE_NOT_SUPPORTED: "language-not-supported"
} as const;

/** One of the values of `SpeechRecognitionErrorCode`. */
export type SpeechRecognitionErrorCode = (typeof SpeechRecognitionErrorCode)[keyof typeof SpeechRecognitionErrorCode];

/** What the recognizer is listening for; WinUI-only. */
export type SpeechRecognitionScenario = "dictation" | "web-search" | "form-filling";

/** What Windows adds to a `SpeechRecognition`; a browser ignores every member. */
export interface SpeechRecognitionExtras {
  /** What the speech is for: free `dictation` (the default), a `web-search` query or `form-filling`. */
  scenario?: SpeechRecognitionScenario;

  /** Words or phrases the speech is expected to be one of; the result is then one of them. */
  phrases?: readonly string[];
}

/** What a recognizer is started with. */
export interface RecognitionOptions {
  readonly language: string;
  readonly isContinuous: boolean;
  readonly isInterimEnabled: boolean;
  readonly maxAlternatives: number;
  readonly scenario: SpeechRecognitionScenario;
  readonly phrases: readonly string[];
}

/** One heard alternative. */
export interface HeardAlternative {
  readonly transcript: string;
  readonly confidence: number;
}

/** How a recognition ended, in the spec's terms. */
export type RecognitionEnding = SpeechRecognitionErrorCode | "completed";

/** What the backend tells about a recognition it runs. */
export interface RecognitionListener {
  onAudioStart(): void;
  onSpeechStart(): void;
  onInterim(transcript: string): void;
  onFinal(alternatives: readonly HeardAlternative[]): void;
  onEnd(ending: RecognitionEnding): void;
}

/** What the page can do to a recognition in progress. */
export interface RecognitionControl {
  stop(): void;
  abort(): void;
}

/** What `SpeechRecognition` listens with: Windows' `SpeechRecognizer` in the app, a fake in the tests. */
export interface SpeechRecognitionBackend {
  access(): PermissionStateName;
  start(options: {
    options: RecognitionOptions;
    listener: RecognitionListener;
  }): RecognitionControl;
}
