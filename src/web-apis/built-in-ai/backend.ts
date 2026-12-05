import type { AiReason } from "./status.ts";

/** The tones of Chrome's `Rewriter`. */
export const RewriterTone = {
  AS_IS: "as-is",
  MORE_FORMAL: "more-formal",
  MORE_CASUAL: "more-casual"
} as const;
/** One of `RewriterTone`. */
export type RewriterTone = (typeof RewriterTone)[keyof typeof RewriterTone];

/** What every request to the model carries. */
export interface AiRequest {
  readonly text: string;
  readonly signal?: AbortSignal;
}

/** A loaded model. */
export interface AiModel {
  prompt(request: AiRequest & {
    readonly systemPrompt?: string;
    readonly onChunk?: (chunk: string) => void;
  }): Promise<string>;
  summarize(request: AiRequest): Promise<string>;
  rewrite(request: AiRequest & { readonly tone: RewriterTone }): Promise<string>;
  close(): void;
}

/** What the built-in AI classes run on; the tests give a fake. */
export interface AiBackend {
  /** Why the model can or cannot be used. It never downloads anything. */
  reason(): AiReason;
  createModel(): Promise<AiModel>;
}
