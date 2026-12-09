import { windowsSpeechSynthesisBackend } from "./speech-synthesis-source.ts";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";
import { defineProperty } from "#src/web-apis/install.js";
import { type SpeechBoundary, SpeechBoundaryKind, type SpeechControl, type SpeechRequest, type SpeechSynthesisBackend, SpeechSynthesisErrorCode, type SpeechSynthesisUtteranceExtras, type SpeechSynthesisVoiceExtras } from "#src/web-apis/speech/speech-synthesis/types.js";
import {
  SpeechSynthesisErrorEvent,
  SpeechSynthesisEvent,
  type SpeechSynthesisEventInit,
  SpeechSynthesisUtterance,
  SpeechSynthesisVoice
} from "#src/web-apis/speech/speech-synthesis/utterance.js";

export type {
  SpeechBoundary,
  SpeechControl,
  SpeechListener,
  SpeechRequest,
  SpeechSilence,
  SpeechSynthesisBackend,
  SpeechSynthesisUtteranceExtras,
  SpeechSynthesisVoiceExtras,
  SpeechVoiceGender,
  SpeechVoiceInfo,
} from "#src/web-apis/speech/speech-synthesis/types.js";
export { SpeechSynthesisErrorCode } from "#src/web-apis/speech/speech-synthesis/types.js";
export {
  SpeechSynthesisErrorEvent,
  SpeechSynthesisEvent,
  SpeechSynthesisUtterance,
  SpeechSynthesisVoice,
} from "#src/web-apis/speech/speech-synthesis/utterance.js";

const MILLISECONDS_PER_SECOND = 1000;

const MIN_RATE = 0.1;

const MAX_RATE = 10;

const MAX_PITCH = 2;

declare global {
  // The extras join the standard types wherever this module is imported.
  interface SpeechSynthesisVoice extends SpeechSynthesisVoiceExtras {}
  interface SpeechSynthesisUtterance extends SpeechSynthesisUtteranceExtras {}
}

interface ActiveSpeech {
  readonly utterance: SpeechSynthesisUtterance;
  control: SpeechControl;
  readonly startedAt: number;
  searchFrom: number;
}

const IDLE_CONTROL = {
  pause: () => undefined,
  resume: () => undefined,
  cancel: () => undefined
} satisfies SpeechControl;

function clamp({ value, minimum, maximum }: {
  value: number;
  minimum: number;
  maximum: number;
}) {
  return Math.min(maximum, Math.max(minimum, value));
}

/** The `speechSynthesis` object. */
export class SpeechSynthesis extends HandlerEventTarget {
  private readonly queue: SpeechSynthesisUtterance[] = [];
  private active: ActiveSpeech | undefined;
  private isPausedNow = false;
  private readonly backend: SpeechSynthesisBackend;

  /** Made by `installSpeechSynthesis`. */
  constructor(backend: SpeechSynthesisBackend) {
    super();
    this.backend = backend;
  }

  get speaking() {
    return this.active !== undefined;
  }

  get pending() {
    return this.queue.length > 0;
  }

  get paused() {
    return this.isPausedNow;
  }

  get onvoiceschanged() {
    return this.getHandler("voiceschanged");
  }

  set onvoiceschanged(handler: EventListener | null) {
    this.setHandler({
      type: "voiceschanged",
      handler
    });
  }

  /** The voices Windows has installed. */
  getVoices() {
    return this.backend.voices().map(info => new SpeechSynthesisVoice(info));
  }

  /**
   * Queues an utterance; it is spoken when the ones before it are done.
   *
   * @throws {TypeError} When the argument is not a `SpeechSynthesisUtterance`.
   */
  speak(utterance: SpeechSynthesisUtterance) {
    const isUtterance = utterance instanceof SpeechSynthesisUtterance;
    if (!isUtterance) {
      throw new TypeError("Failed to execute 'speak' on 'SpeechSynthesis': parameter 1 is not of type 'SpeechSynthesisUtterance'.");
    }

    this.queue.push(utterance);
    this.next();
  }

  /** Drops the queue and stops what is spoken; the spoken utterance gets an `error` event, `canceled`. */
  cancel() {
    this.queue.length = 0;
    this.isPausedNow = false;
    const speech = this.active;
    this.active = undefined;

    const hasSpeech = speech !== undefined;
    if (hasSpeech) {
      speech.control.cancel();
      this.fireError({
        speech,
        code: SpeechSynthesisErrorCode.CANCELED
      });
    }
  }

  /** Pauses what is spoken; nothing starts until `resume()`. */
  pause() {
    const isAlreadyPaused = this.isPausedNow;
    if (isAlreadyPaused) {
      return;
    }

    this.isPausedNow = true;
    const speech = this.active;
    const hasSpeech = speech !== undefined;
    if (hasSpeech) {
      speech.control.pause();
      this.fire({
        speech,
        type: "pause"
      });
    }
  }

  /** Goes on speaking after `pause()`. */
  resume() {
    const isRunning = !this.isPausedNow;
    if (isRunning) {
      return;
    }

    this.isPausedNow = false;
    const speech = this.active;
    const isIdle = speech === undefined;
    if (isIdle) {
      this.next();
      return;
    }

    speech.control.resume();
    this.fire({
      speech,
      type: "resume"
    });
  }

  get [Symbol.toStringTag]() {
    return "SpeechSynthesis";
  }

  private next() {
    const isBusy = this.active !== undefined || this.isPausedNow;
    if (isBusy) {
      return;
    }

    const utterance = this.queue.shift();
    const hasUtterance = utterance !== undefined;
    if (hasUtterance) {
      this.begin(utterance);
    }
  }

  private begin(utterance: SpeechSynthesisUtterance) {
    const speech: ActiveSpeech = {
      utterance,
      control: IDLE_CONTROL,
      startedAt: Date.now(),
      searchFrom: 0
    };
    const isEmpty = utterance.text === "";
    if (isEmpty) {
      this.fire({
        speech,
        type: "start"
      });
      this.fire({
        speech,
        type: "end"
      });
      this.next();
      return;
    }

    this.active = speech;
    speech.control = this.backend.speak({
      request: this.requestOf(utterance),
      listener: {
        onStart: () => {
          this.fire({
            speech,
            type: "start"
          });
        },
        onBoundary: boundary => {
          this.boundary({
            speech,
            boundary
          });
        },
        onEnd: () => {
          this.finish(speech);
        },
        onError: code => {
          this.fail({
            speech,
            code
          });
        }
      }
    });
  }

  private requestOf(utterance: SpeechSynthesisUtterance) {
    return {
      text: utterance.text,
      isSsml: utterance.isSsml,
      voiceId: utterance.voice?.voiceURI,
      language: utterance.lang,
      rate: clamp({
        value: utterance.rate,
        minimum: MIN_RATE,
        maximum: MAX_RATE
      }),
      pitch: clamp({
        value: utterance.pitch,
        minimum: 0,
        maximum: MAX_PITCH
      }),
      volume: clamp({
        value: utterance.volume,
        minimum: 0,
        maximum: 1
      }),
      punctuationSilence: utterance.punctuationSilence,
      appendedSilence: utterance.appendedSilence
    } satisfies SpeechRequest;
  }

  private fire({ speech, type, init = {} }: {
    speech: ActiveSpeech;
    type: string;
    init?: Partial<SpeechSynthesisEventInit>;
  }) {
    speech.utterance.dispatchEvent(
      new SpeechSynthesisEvent(type, {
        utterance: speech.utterance,
        elapsedTime: (Date.now() - speech.startedAt) / MILLISECONDS_PER_SECOND,
        ...init
      })
    );
  }

  private fireError({ speech, code }: {
    speech: ActiveSpeech;
    code: SpeechSynthesisErrorCode;
  }) {
    speech.utterance.dispatchEvent(
      new SpeechSynthesisErrorEvent("error", {
        utterance: speech.utterance,
        elapsedTime: (Date.now() - speech.startedAt) / MILLISECONDS_PER_SECOND,
        error: code
      })
    );
  }

  private boundary({ speech, boundary }: {
    speech: ActiveSpeech;
    boundary: SpeechBoundary;
  }) {
    const isMark = boundary.kind === SpeechBoundaryKind.MARK;
    if (isMark) {
      this.fire({
        speech,
        type: "mark",
        init: {
          name: boundary.text
        }
      });
      return;
    }

    const found = speech.utterance.text.indexOf(boundary.text, speech.searchFrom);
    const isFound = found >= 0;
    const charIndex = isFound ? found : speech.searchFrom;
    speech.searchFrom = charIndex + (boundary.kind === SpeechBoundaryKind.WORD ? boundary.text.length : 0);
    this.fire({
      speech,
      type: "boundary",
      init: {
        name: boundary.kind,
        charIndex,
        charLength: boundary.text.length
      }
    });
  }

  private finish(speech: ActiveSpeech) {
    const isStale = this.active !== speech;
    if (isStale) {
      return;
    }

    this.active = undefined;
    this.fire({
      speech,
      type: "end"
    });
    this.next();
  }

  private fail({ speech, code }: {
    speech: ActiveSpeech;
    code: SpeechSynthesisErrorCode;
  }) {
    const isStale = this.active !== speech;
    if (isStale) {
      return;
    }

    this.active = undefined;
    this.fireError({
      speech,
      code
    });
    this.next();
  }
}

/** What `installSpeechSynthesis` takes. */
export interface SpeechSynthesisInstallOptions {
  /** Stands in for Windows' `SpeechSynthesizer`; the tests give one. */
  readonly backend?: SpeechSynthesisBackend;
}

/**
 * Defines `speechSynthesis`, `SpeechSynthesisUtterance`, `SpeechSynthesisVoice`
 * and the event classes over Windows' `SpeechSynthesizer`, played through a
 * `MediaPlayer`. Nothing is defined until this is called; call it on the
 * thread the app's code runs on.
 *
 * @param options - Test stand-ins.
 * @returns The function that takes them away again.
 */
export function installSpeechSynthesis(options: SpeechSynthesisInstallOptions = {}) {
  const backend = options.backend ?? windowsSpeechSynthesisBackend();
  const synthesis = new SpeechSynthesis(backend);
  const uninstalls = [
    defineProperty({
      name: "speechSynthesis",
      value: synthesis
    }),
    defineProperty({
      name: "SpeechSynthesis",
      value: SpeechSynthesis
    }),
    defineProperty({
      name: "SpeechSynthesisUtterance",
      value: SpeechSynthesisUtterance
    }),
    defineProperty({
      name: "SpeechSynthesisVoice",
      value: SpeechSynthesisVoice
    }),
    defineProperty({
      name: "SpeechSynthesisEvent",
      value: SpeechSynthesisEvent
    }),
    defineProperty({
      name: "SpeechSynthesisErrorEvent",
      value: SpeechSynthesisErrorEvent
    })
  ];
  queueMicrotask(() => {
    synthesis.dispatchEvent(new Event("voiceschanged"));
  });
  return () => {
    synthesis.cancel();
    for (const uninstall of uninstalls.reverse()) {
      uninstall();
    }
  };
}
