import type { AiModel } from "./backend.ts";
import type { PromptOptions } from "./language-model.ts";
import { AiSession, loadModel, windowsAiStatus } from "./session.ts";
import type { AiOptions } from "./session.ts";

/** Chrome's `Summarizer` over Windows AI's `TextSummarizer`; it takes none of Chrome's type, format or length. */
export class Summarizer extends AiSession {
  private constructor(model: AiModel) {
    super(model);
  }

  /** Chrome's `availability()`. */
  static async availability(options: AiOptions = {}) {
    return windowsAiStatus(options).availability;
  }

  /** Loads the model, as `LanguageModel.create` does. */
  static async create(options: AiOptions = {}) {
    return new Summarizer(await loadModel(options));
  }

  /** The summary of a text. */
  async summarize(input: string, { signal }: PromptOptions = {}) {
    return this.openModel().summarize({
      text: input,
      ...signal ? { signal } : {}
    });
  }
}
