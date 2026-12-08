import type { AiModel } from "./backend.ts";
import { answeredHistory, extendedHistory, messagesSchema, modelInputOf } from "./messages.ts";
import type { LanguageModelPrompt } from "./messages.ts";
import { AiSession, loadModel, windowsAiStatus } from "./session.ts";
import type { AiOptions } from "./session.ts";
import { z } from "zod";

const createSchema = z.strictObject({ initialPrompts: messagesSchema.optional() });

/** What `LanguageModel.create` takes: the Prompt API's `initialPrompts`. */
export type LanguageModelCreateOptions = z.input<typeof createSchema> & AiOptions;

/** What a prompt takes besides its input. */
export interface PromptOptions {
  readonly signal?: AbortSignal | undefined;
}

type History = ReturnType<typeof extendedHistory>;

/**
 * Chrome's `LanguageModel` over Windows AI (Phi Silica). The session keeps the
 * conversation and sends all of it with each prompt; calls take their turns in
 * the order made, and one that fails leaves the conversation as it was.
 */
export class LanguageModel extends AiSession {
  private history: History;

  private lastTurn: Promise<unknown> = Promise.resolve();

  private constructor(model: AiModel, history: History) {
    super(model);
    this.history = history;
  }

  /** Chrome's `availability()`; `windowsAiStatus` also says why. */
  static async availability(options: AiOptions = {}) {
    return windowsAiStatus(options).availability;
  }

  /** Loads the model; rejects with `NotSupportedError` or `NotAllowedError` when it cannot. */
  static async create({ backend, ...options }: LanguageModelCreateOptions = {}) {
    const { initialPrompts = [] } = createSchema.parse(options);
    const history = extendedHistory({
      history: [],
      input: initialPrompts
    });
    const model = await loadModel(backend ? { backend } : {});
    return new LanguageModel(model, history);
  }

  /** The whole answer. */
  async prompt(input: LanguageModelPrompt, { signal }: PromptOptions = {}) {
    return this.answer({
      input,
      signal
    });
  }

  /** The answer as it is made, in pieces. */
  promptStreaming(input: LanguageModelPrompt, { signal }: PromptOptions = {}) {
    this.openModel();
    const cancel = new AbortController();
    const answer = (onChunk: (chunk: string) => void) => this.answer({
      input,
      signal: signal ? AbortSignal.any([signal, cancel.signal]) : cancel.signal,
      onChunk
    });
    return new ReadableStream<string>({
      async start(controller) {
        await answer(chunk => controller.enqueue(chunk));
        controller.close();
      },
      cancel: () => cancel.abort()
    });
  }

  /** Adds to the conversation without asking for an answer. */
  async append(input: LanguageModelPrompt, { signal }: PromptOptions = {}) {
    this.openModel();
    await this.takeTurn(async () => {
      signal?.throwIfAborted();
      this.history = extendedHistory({
        history: this.history,
        input
      });
    });
  }

  private async answer({ input, signal, onChunk }: {
    input: LanguageModelPrompt;
    signal: AbortSignal | undefined;
    onChunk?: (chunk: string) => void;
  }) {
    this.openModel();
    return this.takeTurn(async () => {
      signal?.throwIfAborted();
      const history = extendedHistory({
        history: this.history,
        input
      });
      const answer = await this.openModel().prompt({
        ...modelInputOf(history),
        ...signal ? { signal } : {},
        ...onChunk ? { onChunk } : {}
      });
      signal?.throwIfAborted();
      this.history = answeredHistory({
        history,
        answer
      });
      return answer;
    });
  }

  private async takeTurn<T>(turn: () => Promise<T>) {
    const result = this.lastTurn.then(turn);
    this.lastTurn = result.catch(() => undefined);
    return result;
  }
}
