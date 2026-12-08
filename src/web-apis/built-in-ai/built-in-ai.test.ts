import type { AiBackend, AiModel } from "./backend.ts";
import { RewriterTone } from "./backend.ts";
import { LanguageModel } from "./language-model.ts";
import { MessageRole } from "./messages.ts";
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
  assert.deepEqual(await Array.fromAsync(session.promptStreaming("hi")), ["S", "User: hi\nAssistant: Shi\nUser: hi\nAssistant:"]);
  const rewriter = await Rewriter.create({
    backend,
    tone: RewriterTone.MORE_FORMAL
  });
  assert.equal(await rewriter.rewrite("a"), "more-formal: a");
  session.destroy();
  await assert.rejects(session.prompt("hi"), { name: "InvalidStateError" });
});

function recordingBackend() {
  const requests: Parameters<AiModel["prompt"]>[0][] = [];
  const model = {
    async prompt(request) {
      requests.push(request);
      const isFailure = request.text.endsWith("fail\nAssistant:");
      if (isFailure) {
        throw new Error("no answer");
      }

      return `A${requests.length}`;
    },
    summarize: async ({ text }) => text,
    rewrite: async ({ text }) => text,
    close() {}
  } satisfies AiModel;
  return {
    requests,
    reason: () => AiReason.READY,
    createModel: () => Promise.resolve(model)
  };
}

test("keeps the conversation of initialPrompts, append and prompt", async () => {
  const backend = recordingBackend();
  const session = await LanguageModel.create({
    backend,
    initialPrompts: [{
      role: MessageRole.SYSTEM,
      content: "S"
    }, {
      role: MessageRole.USER,
      content: "one"
    }]
  });
  await session.append([{
    role: MessageRole.ASSISTANT,
    content: [{
      type: "text",
      value: "two"
    }]
  }]);
  await Promise.all([session.prompt("three"), assert.rejects(session.prompt("fail")), session.prompt("four")]);
  assert.equal(backend.requests.at(-1)?.systemPrompt, "S");
  assert.equal(
    backend.requests.at(-1)?.text,
    "User: one\nAssistant: two\nUser: three\nAssistant: A1\nUser: four\nAssistant:"
  );
});

test("continues a prefix, and refuses a misplaced system message or prefix", async () => {
  const backend = recordingBackend();
  const session = await LanguageModel.create({ backend });
  await session.prompt([{
    role: MessageRole.USER,
    content: "q"
  }, {
    role: MessageRole.ASSISTANT,
    content: "{",
    prefix: true
  }]);
  assert.equal(backend.requests[0]?.text, "User: q\nAssistant: {");
  await session.prompt("next");
  assert.equal(backend.requests[1]?.text, "User: q\nAssistant: {A1\nUser: next\nAssistant:");
  await assert.rejects(
          session.append([{
    role: MessageRole.SYSTEM,
    content: "late"
  }]), TypeError
        );
  await assert.rejects(
          session.append([{
    role: MessageRole.USER,
    content: "q",
    prefix: true
  }]), { name: "SyntaxError" }
        );
});
