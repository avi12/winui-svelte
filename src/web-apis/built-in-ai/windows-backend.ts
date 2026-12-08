import { RewriterTone } from "./backend.ts";
import type { AiBackend, AiModel } from "./backend.ts";
import { isAccessDenied, reasonOfFeature } from "#src/winrt/ai-readiness.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { LanguageModel } from "#winui/microsoft/windows/ai/text/LanguageModel";
import { LanguageModelOptions } from "#winui/microsoft/windows/ai/text/LanguageModelOptions";
import { LanguageModelResponseStatus } from "#winui/microsoft/windows/ai/text/LanguageModelResponseStatus";
import type { LanguageModelResponseResult } from "#winui/microsoft/windows/ai/text/LanguageModelResponseResult";
import { TextRewriter } from "#winui/microsoft/windows/ai/text/TextRewriter";
import { TextRewriteTone } from "#winui/microsoft/windows/ai/text/TextRewriteTone";
import { TextSummarizer } from "#winui/microsoft/windows/ai/text/TextSummarizer";

const tones = {
  [RewriterTone.AS_IS]: TextRewriteTone.Default,
  [RewriterTone.MORE_FORMAL]: TextRewriteTone.Formal,
  [RewriterTone.MORE_CASUAL]: TextRewriteTone.Casual
} as const satisfies Record<RewriterTone, number>;

function textOf({ status, text, extendedError }: LanguageModelResponseResult) {
  const isComplete = status === LanguageModelResponseStatus.Complete;
  if (isComplete) {
    return text;
  }

  const isTooLong = status === LanguageModelResponseStatus.PromptLargerThanContext;
  throw domException({
    name: isTooLong ? DomErrorName.QUOTA_EXCEEDED : DomErrorName.NOT_ALLOWED,
    message: `Windows AI gave no answer (status ${status}, error ${extendedError})`
  });
}

function modelOf(model: LanguageModel) {
  return {
    async prompt({ text, systemPrompt, onChunk, signal }) {
      const pending = systemPrompt === undefined
        ? model.generateResponseAsync(text, signal)
        : model.generateResponseAsync(model.createContext(systemPrompt), text, new LanguageModelOptions(), signal);
      if (onChunk) {
        void pending.progress(onChunk);
      }

      return textOf(await pending);
    },
    async summarize({ text, signal }) {
      return textOf(await new TextSummarizer(model).summarizeAsync(text, signal));
    },
    async rewrite({ text, tone, signal }) {
      return textOf(await new TextRewriter(model).rewriteAsync(text, tones[tone], signal));
    },
    close: () => model.close()
  } satisfies AiModel;
}

/**
 * Windows AI's language model (`Microsoft.Windows.AI.Text`). It never calls
 * `EnsureReadyAsync`, so nothing is downloaded.
 *
 * @returns The backend.
 */
export function windowsAiBackend() {
  return {
    reason: () => reasonOfFeature(() => LanguageModel.getReadyState()),
    async createModel() {
      try {
        return modelOf(await LanguageModel.createAsync());
      } catch (error) {
        throw domException({
          name: isAccessDenied(error) ? DomErrorName.NOT_ALLOWED : DomErrorName.NOT_SUPPORTED,
          message: `Windows AI's model cannot be loaded (a missing unlock token reads as access denied): ${String(error)}`
        });
      }
    }
  } satisfies AiBackend;
}
