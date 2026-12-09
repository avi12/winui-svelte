import type { HeardAlternative, SpeechRecognitionErrorCode } from "#src/web-apis/speech/speech-recognition/types.js";

/** The standard `SpeechRecognitionAlternative`. */
export class SpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;

  /** Made by the recognizer. */
  constructor(alternative: HeardAlternative) {
    this.transcript = alternative.transcript;
    this.confidence = alternative.confidence;
  }
}

/** The standard `SpeechRecognitionResult`: the alternatives heard for one phrase, indexable. */
export class SpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternative;

  /** Made by the recognizer. */
  constructor({ alternatives, isFinal }: {
    alternatives: readonly HeardAlternative[];
    isFinal: boolean;
  }) {
    this.isFinal = isFinal;
    this.length = alternatives.length;
    for (const [i, alternative] of alternatives.entries()) {
      Object.defineProperty(this, i, {
        value: new SpeechRecognitionAlternative(alternative),
        enumerable: true
      });
    }
  }

  /** The alternative at an index, or `null`. */
  item(index: number) {
    return this[index] ?? null;
  }
}

/** The standard `SpeechRecognitionResultList`. */
export class SpeechRecognitionResultList {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResult;

  /** Made by the recognizer. */
  constructor(results: readonly SpeechRecognitionResult[]) {
    this.length = results.length;
    for (const [i, result] of results.entries()) {
      Object.defineProperty(this, i, {
        value: result,
        enumerable: true
      });
    }
  }

  /** The result at an index, or `null`. */
  item(index: number) {
    return this[index] ?? null;
  }
}

/** The `result` and `nomatch` event. */
export class SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;

  constructor(type: string, init: {
    resultIndex: number;
    results: SpeechRecognitionResultList;
  }) {
    super(type);
    this.resultIndex = init.resultIndex;
    this.results = init.results;
  }
}

/** The `error` event. */
export class SpeechRecognitionErrorEvent extends Event {
  readonly error: SpeechRecognitionErrorCode;
  readonly message: string;

  constructor(type: string, init: {
    error: SpeechRecognitionErrorCode;
    message?: string;
  }) {
    super(type);
    this.error = init.error;
    this.message = init.message ?? "";
  }
}

/** The standard `SpeechGrammarList`; Windows takes the extra `phrases` instead of grammars. */
export class SpeechGrammarList {
  private readonly grammars: {
    src: string;
    weight: number;
  }[] = [];

  get length() {
    return this.grammars.length;
  }

  /** Adds a grammar by text. */
  addFromString(grammar: string, weight = 1) {
    this.grammars.push({
      src: grammar,
      weight
    });
  }

  /** Adds a grammar by address. */
  addFromURI(src: string, weight = 1) {
    this.grammars.push({
      src,
      weight
    });
  }
}
