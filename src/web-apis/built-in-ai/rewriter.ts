import { RewriterTone } from "./backend.ts";
import type { AiModel } from "./backend.ts";
import type { PromptOptions } from "./language-model.ts";
import { AiSession, loadModel, windowsAiStatus } from "./session.ts";
import type { AiOptions } from "./session.ts";
import { z } from "zod";

const toneSchema = z.enum(RewriterTone).default(RewriterTone.AS_IS);

/** What `Rewriter.create` takes: Chrome's `tone`. */
export interface RewriterCreateOptions extends AiOptions {
  readonly tone?: RewriterTone;
}

/** Chrome's `Rewriter` over Windows AI's `TextRewriter`. */
export class Rewriter extends AiSession {
  /** The tone every rewrite takes. */
  readonly tone: RewriterTone;

  private constructor(model: AiModel, tone: RewriterTone) {
    super(model);
    this.tone = tone;
  }

  /** Chrome's `availability()`. */
  static async availability(options: AiOptions = {}) {
    return windowsAiStatus(options).availability;
  }

  /** Loads the model, as `LanguageModel.create` does. */
  static async create({ tone, ...options }: RewriterCreateOptions = {}) {
    const parsed = toneSchema.parse(tone);
    return new Rewriter(await loadModel(options), parsed);
  }

  /** The text, rewritten in the session's tone. */
  async rewrite(input: string, { signal }: PromptOptions = {}) {
    return this.openModel().rewrite({
      text: input,
      tone: this.tone,
      ...signal ? { signal } : {}
    });
  }
}
