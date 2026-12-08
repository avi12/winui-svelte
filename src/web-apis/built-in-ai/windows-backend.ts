import { RewriterTone } from "./backend.ts";
import type { AiBackend, AiModel } from "./backend.ts";
import { AiReason } from "./status.ts";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { AIFeatureReadyState } from "#winui/microsoft/windows/ai/AIFeatureReadyState";
import { LanguageModel } from "#winui/microsoft/windows/ai/text/LanguageModel";
import { LanguageModelOptions } from "#winui/microsoft/windows/ai/text/LanguageModelOptions";
import { LanguageModelResponseStatus } from "#winui/microsoft/windows/ai/text/LanguageModelResponseStatus";
import type { LanguageModelResponseResult } from "#winui/microsoft/windows/ai/text/LanguageModelResponseResult";
import { TextRewriter } from "#winui/microsoft/windows/ai/text/TextRewriter";
import { TextRewriteTone } from "#winui/microsoft/windows/ai/text/TextRewriteTone";
import { TextSummarizer } from "#winui/microsoft/windows/ai/text/TextSummarizer";

// E_ACCESSDENIED, as it appears in the error text of a refused WinRT call:
// what a Limited Access Feature answers without its unlock token.
const ACCESS_DENIED = /0x80070005|-2147024891|access is denied/iu;

const reasonByState = new Map<number, AiReason>([
  [AIFeatureReadyState.Ready, AiReason.READY],
  [AIFeatureReadyState.NotReady, AiReason.MODEL_NOT_INSTALLED],
  [AIFeatureReadyState.NotSupportedOnCurrentSystem, AiReason.UNSUPPORTED_HARDWARE],
  [AIFeatureReadyState.NotCompatibleWithSystemHardware, AiReason.UNSUPPORTED_HARDWARE],
  [AIFeatureReadyState.DisabledByUser, AiReason.DISABLED_BY_USER],
  [AIFeatureReadyState.CapabilityMissing, AiReason.CAPABILITY_MISSING],
  [AIFeatureReadyState.OSUpdateNeeded, AiReason.OS_UPDATE_NEEDED]
]);

const tones = {
  [RewriterTone.AS_IS]: TextRewriteTone.Default,
  [RewriterTone.MORE_FORMAL]: TextRewriteTone.Formal,
  [RewriterTone.MORE_CASUAL]: TextRewriteTone.Casual
} as const satisfies Record<RewriterTone, number>;

function isAccessDenied(error: unknown) {
  return ACCESS_DENIED.test(String(error));
}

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
    reason() {
      try {
        return reasonByState.get(LanguageModel.getReadyState()) ?? AiReason.NOT_PROVIDED;
      } catch (error) {
        return isAccessDenied(error) ? AiReason.ACCESS_DENIED : AiReason.NOT_PROVIDED;
      }
    },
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
