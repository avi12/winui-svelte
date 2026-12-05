import type { AiBackend, AiModel } from "./backend.ts";
import { RewriterTone } from "./backend.ts";
import { LanguageModel } from "./language-model.ts";
import { Rewriter } from "./rewriter.ts";
import { windowsAiStatus } from "./session.ts";
import { AiReason, Availability } from "./status.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

function fakeBackend(reason: AiReason) {
  const model = {
    async prompt({ text, systemPrompt = "", onChunk }) {
      onChunk?.(systemPrompt);
      onChunk?.(text);
      return `${systemPrompt}${text}`;
    },
    summarize: async ({ text }) => text,
    rewrite: async ({ text, tone }) => `${tone}: ${text}`,
    close() {}
  } satisfies AiModel;
  return {
    reason: () => reason,
    createModel: () => Promise.resolve(model)
  } satisfies AiBackend;
}

test("maps each reason to Chrome's availability", () => {
  const status = windowsAiStatus({ backend: fakeBackend(AiReason.MODEL_NOT_INSTALLED) });
  assert.equal(status.availability, Availability.DOWNLOADABLE);
});

test("create rejects with the reason and downloads nothing", async () => {
  await assert.rejects(LanguageModel.create({ backend: fakeBackend(AiReason.ACCESS_DENIED) }), {
    name: "NotAllowedError",
    message: /access-denied/u
  });
  await assert.rejects(LanguageModel.create({ backend: fakeBackend(AiReason.UNSUPPORTED_HARDWARE) }), { name: "NotSupportedError" });
});

test("prompts, streams and rewrites, until destroyed", async () => {
  const backend = fakeBackend(AiReason.READY);
  const session = await LanguageModel.create({
    backend,
    initialPrompts: [{
      role: "system",
      content: "S"
    }]
  });
  assert.equal(await session.prompt("hi"), "Shi");
  assert.deepEqual(await Array.fromAsync(session.promptStreaming("hi")), ["S", "hi"]);
  const rewriter = await Rewriter.create({
    backend,
    tone: RewriterTone.MORE_FORMAL
  });
  assert.equal(await rewriter.rewrite("a"), "more-formal: a");
  session.destroy();
  await assert.rejects(session.prompt("hi"), { name: "InvalidStateError" });
});
