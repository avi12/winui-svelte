import { windowsSpeechRecognitionBackend } from "./speech-recognition-source.ts";
import { MediaPermission, windowsMediaAccess } from "#src/web-apis/capture/media-access.js";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";
import { defineProperty } from "#src/web-apis/install.js";
import {
  SpeechGrammarList,
  SpeechRecognitionErrorEvent,
  SpeechRecognitionEvent,
  SpeechRecognitionResult,
  SpeechRecognitionResultList
} from "#src/web-apis/speech/speech-recognition/results.js";
import {
  type HeardAlternative,
  type RecognitionControl,
  type RecognitionEnding,
  type RecognitionListener,
  type SpeechRecognitionBackend,
  SpeechRecognitionErrorCode,
  type SpeechRecognitionExtras,
  type SpeechRecognitionScenario
} from "#src/web-apis/speech/speech-recognition/types.js";
import { PermissionStateName } from "#src/web-apis/system/permissions.js";

export type {
  HeardAlternative,
  RecognitionControl,
  RecognitionEnding,
  RecognitionListener,
  RecognitionOptions,
  SpeechRecognitionBackend,
  SpeechRecognitionExtras,
  SpeechRecognitionScenario,
} from "#src/web-apis/speech/speech-recognition/types.js";
export { SpeechRecognitionErrorCode } from "#src/web-apis/speech/speech-recognition/types.js";
export {
  SpeechGrammarList,
  SpeechRecognitionAlternative,
  SpeechRecognitionErrorEvent,
  SpeechRecognitionEvent,
  SpeechRecognitionResult,
  SpeechRecognitionResultList,
} from "#src/web-apis/speech/speech-recognition/results.js";

declare global {
  // The extras join the standard type wherever this module is imported.
  interface SpeechRecognition extends SpeechRecognitionExtras {}
}

/** The standard `SpeechRecognition`: listens to the microphone and reports what was said. */
export class SpeechRecognition extends HandlerEventTarget {
  continuous = false;
  interimResults = false;
  lang = "";
  maxAlternatives = 1;
  grammars = new SpeechGrammarList();
  scenario: SpeechRecognitionScenario = "dictation";
  phrases: readonly string[] = [];
  private control: RecognitionControl | undefined;
  private finals: SpeechRecognitionResult[] = [];
  private isSpeechHeard = false;
  private isAudioStarted = false;
  private readonly backend: SpeechRecognitionBackend;

  /** Made by `new SpeechRecognition()` once `installSpeechRecognition` ran. */
  constructor(backend: SpeechRecognitionBackend) {
    super();
    this.backend = backend;
  }

  get onstart() {
    return this.getHandler("start");
  }

  set onstart(handler: EventListener | null) {
    this.setHandler({
      type: "start",
      handler
    });
  }

  get onaudiostart() {
    return this.getHandler("audiostart");
  }

  set onaudiostart(handler: EventListener | null) {
    this.setHandler({
      type: "audiostart",
      handler
    });
  }

  get onsoundstart() {
    return this.getHandler("soundstart");
  }

  set onsoundstart(handler: EventListener | null) {
    this.setHandler({
      type: "soundstart",
      handler
    });
  }

  get onspeechstart() {
    return this.getHandler("speechstart");
  }

  set onspeechstart(handler: EventListener | null) {
    this.setHandler({
      type: "speechstart",
      handler
    });
  }

  get onspeechend() {
    return this.getHandler("speechend");
  }

  set onspeechend(handler: EventListener | null) {
    this.setHandler({
      type: "speechend",
      handler
    });
  }

  get onsoundend() {
    return this.getHandler("soundend");
  }

  set onsoundend(handler: EventListener | null) {
    this.setHandler({
      type: "soundend",
      handler
    });
  }

  get onaudioend() {
    return this.getHandler("audioend");
  }

  set onaudioend(handler: EventListener | null) {
    this.setHandler({
      type: "audioend",
      handler
    });
  }

  get onresult() {
    return this.getHandler("result");
  }

  set onresult(handler: EventListener | null) {
    this.setHandler({
      type: "result",
      handler
    });
  }

  get onnomatch() {
    return this.getHandler("nomatch");
  }

  set onnomatch(handler: EventListener | null) {
    this.setHandler({
      type: "nomatch",
      handler
    });
  }

  get onerror() {
    return this.getHandler("error");
  }

  set onerror(handler: EventListener | null) {
    this.setHandler({
      type: "error",
      handler
    });
  }

  get onend() {
    return this.getHandler("end");
  }

  set onend(handler: EventListener | null) {
    this.setHandler({
      type: "end",
      handler
    });
  }

  /**
   * Starts listening. A denied microphone ends with a `not-allowed` error.
   *
   * @throws {DOMException} `InvalidStateError` when it already listens.
   */
  start() {
    const isListening = this.control !== undefined;
    if (isListening) {
      throw new DOMException("recognition has already started", "InvalidStateError");
    }

    this.finals = [];
    this.isSpeechHeard = false;
    this.isAudioStarted = false;
    const isDenied = this.backend.access() === PermissionStateName.DENIED;
    if (isDenied) {
      this.end(SpeechRecognitionErrorCode.NOT_ALLOWED);
      return;
    }

    this.dispatchEvent(new Event("start"));

    this.control = this.backend.start({
      options: {
        language: this.lang,
        isContinuous: this.continuous,
        isInterimEnabled: this.interimResults,
        maxAlternatives: Math.max(1, this.maxAlternatives),
        scenario: this.scenario,
        phrases: this.phrases
      },
      listener: this.listener()
    });
  }

  /** Stops listening and reports what was heard so far. */
  stop() {
    this.control?.stop();
  }

  /** Stops listening and drops what was heard so far. */
  abort() {
    this.control?.abort();
  }

  get [Symbol.toStringTag]() {
    return "SpeechRecognition";
  }

  private listener() {
    return {
      onAudioStart: () => {
        this.isAudioStarted = true;
        this.dispatchEvent(new Event("audiostart"));
      },
      onSpeechStart: () => {
        this.beginSpeech();
      },
      onInterim: transcript => {
        this.beginSpeech();
        this.report({
          transcript,
          isFinal: false
        });
      },
      onFinal: alternatives => {
        this.beginSpeech();
        const isEmpty = alternatives.length === 0;
        if (isEmpty) {
          this.dispatchEvent(
            new SpeechRecognitionEvent("nomatch", {
              resultIndex: this.finals.length,
              results: new SpeechRecognitionResultList(this.finals)
            })
          );
          return;
        }

        this.report({
          transcript: "",
          isFinal: true,
          alternatives
        });
      },
      onEnd: ending => {
        this.end(ending);
      }
    } satisfies RecognitionListener;
  }

  private beginSpeech() {
    if (this.isSpeechHeard) {
      return;
    }

    this.isSpeechHeard = true;
    this.dispatchEvent(new Event("soundstart"));
    this.dispatchEvent(new Event("speechstart"));
  }

  private report({
    transcript, isFinal, alternatives = [{
      transcript,
      confidence: 0
    }]
  }: {
    transcript: string;
    isFinal: boolean;
    alternatives?: readonly HeardAlternative[];
  }) {
    const isInterimHidden = !isFinal && !this.interimResults;
    if (isInterimHidden) {
      return;
    }

    const result = new SpeechRecognitionResult({
      alternatives: alternatives.slice(0, Math.max(1, this.maxAlternatives)),
      isFinal
    });
    const resultIndex = this.finals.length;
    if (isFinal) {
      this.finals.push(result);
    }

    const all = isFinal ? this.finals : [...this.finals, result];
    this.dispatchEvent(
      new SpeechRecognitionEvent("result", {
        resultIndex,
        results: new SpeechRecognitionResultList(all)
      })
    );
  }

  private end(ending: RecognitionEnding) {
    this.control = undefined;

    if (this.isSpeechHeard) {
      this.dispatchEvent(new Event("speechend"));
      this.dispatchEvent(new Event("soundend"));
    }

    if (this.isAudioStarted) {
      this.dispatchEvent(new Event("audioend"));
    }

    const isError = ending !== "completed";
    if (isError) {
      this.dispatchEvent(new SpeechRecognitionErrorEvent("error", { error: ending }));
    }

    this.dispatchEvent(new Event("end"));
  }
}

/** What `installSpeechRecognition` takes. */
export interface SpeechRecognitionInstallOptions {
  /** Stands in for Windows' `SpeechRecognizer`; the tests give one. */
  readonly backend?: SpeechRecognitionBackend;
}

/**
 * Defines `SpeechRecognition` and `webkitSpeechRecognition` over Windows'
 * `SpeechRecognizer`; the Permissions API's `microphone` is answered by
 * `installMediaDevices`. Nothing
 * is defined until this is called; call it on the thread the app's code runs
 * on.
 *
 * @param options - Test stand-ins.
 * @returns The function that takes them away again.
 */
export function installSpeechRecognition(options: SpeechRecognitionInstallOptions = {}) {
  const backend = options.backend ?? windowsSpeechRecognitionBackend({
    access: () => windowsMediaAccess(MediaPermission.MICROPHONE)
  });
  class BoundSpeechRecognition extends SpeechRecognition {
    constructor() {
      super(backend);
    }
  }

  const uninstalls = [
    defineProperty({
      name: "SpeechRecognition",
      value: BoundSpeechRecognition
    }),
    defineProperty({
      name: "webkitSpeechRecognition",
      value: BoundSpeechRecognition
    }),
    defineProperty({
      name: "SpeechRecognitionEvent",
      value: SpeechRecognitionEvent
    }),
    defineProperty({
      name: "SpeechRecognitionErrorEvent",
      value: SpeechRecognitionErrorEvent
    }),
    defineProperty({
      name: "SpeechGrammarList",
      value: SpeechGrammarList
    }),
    defineProperty({
      name: "webkitSpeechGrammarList",
      value: SpeechGrammarList
    })
  ];
  return () => {
    for (const uninstall of uninstalls.reverse()) {
      uninstall();
    }
  };
}
