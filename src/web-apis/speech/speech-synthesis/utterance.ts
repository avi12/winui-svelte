import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";
import type {
  SpeechSilence,
  SpeechSynthesisErrorCode,
  SpeechVoiceGender,
  SpeechVoiceInfo
} from "#src/web-apis/speech/speech-synthesis/types.js";

/** The standard `SpeechSynthesisVoice`. */
export class SpeechSynthesisVoice {
  readonly voiceURI: string;
  readonly name: string;
  readonly lang: string;
  readonly localService: boolean;
  readonly default: boolean;
  readonly gender: SpeechVoiceGender;
  readonly description: string;

  /** Made by `speechSynthesis.getVoices()`. */
  constructor(info: SpeechVoiceInfo) {
    this.voiceURI = info.id;
    this.name = info.name;
    this.lang = info.language;
    this.localService = info.isLocal;
    this.default = info.isDefault;
    this.gender = info.gender;
    this.description = info.description;
  }

  get [Symbol.toStringTag]() {
    return "SpeechSynthesisVoice";
  }
}

/** What `new SpeechSynthesisEvent(type, init)` takes. */
export interface SpeechSynthesisEventInit extends EventInit {
  readonly utterance: SpeechSynthesisUtterance;
  readonly charIndex?: number;
  readonly charLength?: number;
  readonly elapsedTime?: number;
  readonly name?: string;
}

/** The event of an utterance: `start`, `end`, `pause`, `resume`, `mark` and `boundary`. */
export class SpeechSynthesisEvent extends Event {
  readonly utterance: SpeechSynthesisUtterance;
  readonly charIndex: number;
  readonly charLength: number;
  readonly elapsedTime: number;
  readonly name: string;

  constructor(type: string, init: SpeechSynthesisEventInit) {
    super(type, init);
    this.utterance = init.utterance;
    this.charIndex = init.charIndex ?? 0;
    this.charLength = init.charLength ?? 0;
    this.elapsedTime = init.elapsedTime ?? 0;
    this.name = init.name ?? "";
  }
}

/** The `error` event of an utterance. */
export class SpeechSynthesisErrorEvent extends SpeechSynthesisEvent {
  readonly error: SpeechSynthesisErrorCode;

  constructor(type: string, init: SpeechSynthesisEventInit & { readonly error: SpeechSynthesisErrorCode }) {
    super(type, init);
    this.error = init.error;
  }
}

/** The standard `SpeechSynthesisUtterance`: a text to speak, and how. */
export class SpeechSynthesisUtterance extends HandlerEventTarget {
  text: string;
  lang = "";
  voice: Pick<SpeechSynthesisVoice, "voiceURI"> | null = null;
  volume = 1;
  rate = 1;
  pitch = 1;
  isSsml = false;
  punctuationSilence: SpeechSilence = "default";
  appendedSilence: SpeechSilence = "default";

  constructor(text = "") {
    super();
    this.text = String(text);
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

  get onend() {
    return this.getHandler("end");
  }

  set onend(handler: EventListener | null) {
    this.setHandler({
      type: "end",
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

  get onpause() {
    return this.getHandler("pause");
  }

  set onpause(handler: EventListener | null) {
    this.setHandler({
      type: "pause",
      handler
    });
  }

  get onresume() {
    return this.getHandler("resume");
  }

  set onresume(handler: EventListener | null) {
    this.setHandler({
      type: "resume",
      handler
    });
  }

  get onmark() {
    return this.getHandler("mark");
  }

  set onmark(handler: EventListener | null) {
    this.setHandler({
      type: "mark",
      handler
    });
  }

  get onboundary() {
    return this.getHandler("boundary");
  }

  set onboundary(handler: EventListener | null) {
    this.setHandler({
      type: "boundary",
      handler
    });
  }

  get [Symbol.toStringTag]() {
    return "SpeechSynthesisUtterance";
  }
}
