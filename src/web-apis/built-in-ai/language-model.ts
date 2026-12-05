import type { AiModel } from "./backend.ts";
import { AiSession, loadModel, windowsAiStatus } from "./session.ts";
import type { AiOptions } from "./session.ts";
import { z } from "zod";

const createSchema = z.strictObject({
  initialPrompts: z.tuple([z.strictObject({
    role: z.literal("system"),
    content: z.string()
  })]).optional()
});

/** What `LanguageModel.create` takes: Chrome's `initialPrompts`, of which Windows takes one system prompt. */
export type LanguageModelCreateOptions = z.input<typeof createSchema> & AiOptions;

/** What a prompt takes besides its text. */
export interface PromptOptions {
  readonly signal?: AbortSignal;
}

/**
 * Chrome's `LanguageModel` over Windows AI (Phi Silica). Each prompt stands
 * alone: the session keeps no conversation.
 */
export class LanguageModel extends AiSession {
  private readonly systemPrompt: string | undefined;

  private constructor(model: AiModel, systemPrompt: string | undefined) {
    super(model);
    this.systemPrompt = systemPrompt;
  }

  /** Chrome's `availability()`; `windowsAiStatus` also says why. */
  static async availability(options: AiOptions = {}) {
    return windowsAiStatus(options).availability;
  }

  /** Loads the model; rejects with `NotSupportedError` or `NotAllowedError` when it cannot. */
  static async create({ backend, ...options }: LanguageModelCreateOptions = {}) {
    const { initialPrompts } = createSchema.parse(options);
    const model = await loadModel(backend ? { backend } : {});
    return new LanguageModel(model, initialPrompts?.[0].content);
  }

  /** The whole answer. */
  async prompt(input: string, { signal }: PromptOptions = {}) {
    return this.openModel().prompt(
      this.requestOf({
        input,
        signal
      })
    );
  }

  /** The answer as it is made, in pieces. */
  promptStreaming(input: string, { signal }: PromptOptions = {}) {
    const model = this.openModel();
    const request = this.requestOf({
      input,
      signal
    });
    const cancel = new AbortController();
    return new ReadableStream<string>({
      async start(controller) {
        await model.prompt({
          ...request,
          signal: signal ? AbortSignal.any([signal, cancel.signal]) : cancel.signal,
          onChunk: chunk => controller.enqueue(chunk)
        });
        controller.close();
      },
      cancel: () => cancel.abort()
    });
  }

  private requestOf({ input, signal }: {
    input: string;
    signal: AbortSignal | undefined;
  }) {
    return {
      text: input,
      ...this.systemPrompt === undefined ? {} : { systemPrompt: this.systemPrompt },
      ...signal ? { signal } : {}
    };
  }
}
