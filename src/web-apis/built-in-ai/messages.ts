import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { z } from "zod";

/** The roles of the Prompt API's messages. */
export const MessageRole = {
  SYSTEM: "system",
  USER: "user",
  ASSISTANT: "assistant"
} as const;
/** One of `MessageRole`. */
export type MessageRole = (typeof MessageRole)[keyof typeof MessageRole];

/** The kinds of content part Windows takes. */
export const MessageContentType = { TEXT: "text" } as const;
/** One of `MessageContentType`. */
export type MessageContentType = (typeof MessageContentType)[keyof typeof MessageContentType];

const SPEAKERS = {
  [MessageRole.SYSTEM]: "System",
  [MessageRole.USER]: "User",
  [MessageRole.ASSISTANT]: "Assistant"
} as const satisfies Record<MessageRole, string>;

const contentSchema = z.union([
  z.string(),
  z.array(
    z.strictObject({
    type: z.enum(MessageContentType),
    value: z.string()
  })
  ).transform(parts => parts.map(part => part.value).join(""))
]);

export const messagesSchema = z.array(
                                z.strictObject({
  role: z.enum(MessageRole),
  content: contentSchema,
  prefix: z.boolean().optional()
})
                              );

/** A message of the Prompt API; the content is text. */
export type LanguageModelMessage = z.input<typeof messagesSchema>[number];

/** What `prompt` and `append` take: a user's text, or messages. */
export type LanguageModelPrompt = string | readonly LanguageModelMessage[];

type Message = z.output<typeof messagesSchema>[number];

// The Prompt API's rules: only the conversation's first message may be the
// system's, and only a last assistant message may be a prefix to continue.
function assertOrder({ history, added }: {
  history: readonly Message[];
  added: readonly Message[];
}) {
  for (const [iMessage, { role, prefix }] of added.entries()) {
    const isLateSystem = role === MessageRole.SYSTEM && history.length + iMessage > 0;
    if (isLateSystem) {
      throw new TypeError("Only the first of the initial prompts may be a system message");
    }

    const isLastAssistant = role === MessageRole.ASSISTANT && iMessage === added.length - 1;
    const isMisplacedPrefix = prefix === true && !isLastAssistant;
    if (isMisplacedPrefix) {
      throw domException({
        name: DomErrorName.SYNTAX,
        message: "Only a last assistant message may be a prefix"
      });
    }
  }
}

/** The conversation with `input` added; throws when the Prompt API refuses it. */
export function extendedHistory({ history, input }: {
  history: readonly Message[];
  input: LanguageModelPrompt;
}) {
  const added = messagesSchema.parse(
    typeof input === "string"
      ? [{
          role: MessageRole.USER,
          content: input
        }]
      : input
  );
  assertOrder({
    history,
    added
  });
  return [...history, ...added];
}

// Windows AI takes one text, so a conversation is written out as a transcript.
// A lone user message goes as it is.
function transcriptOf(messages: readonly Message[]) {
  const [first] = messages;
  const isLoneUserMessage = messages.length === 1 && first?.role === MessageRole.USER;
  if (isLoneUserMessage) {
    return first.content;
  }

  const lines = messages.map(({ role, content }) => `${SPEAKERS[role]}: ${content}`);
  const isContinuation = messages.at(-1)?.prefix === true;
  if (!isContinuation) {
    lines.push(`${SPEAKERS[MessageRole.ASSISTANT]}:`);
  }

  return lines.join("\n");
}

/** The text and system prompt the model gets for a conversation. */
export function modelInputOf(history: readonly Message[]) {
  const [first] = history;
  const isSystemFirst = first?.role === MessageRole.SYSTEM;
  if (!isSystemFirst) {
    return { text: transcriptOf(history) };
  }

  return {
    text: transcriptOf(history.slice(1)),
    systemPrompt: first.content
  };
}

/** The conversation with the model's answer; an answer to a prefix completes that message. */
export function answeredHistory({ history, answer }: {
  history: readonly Message[];
  answer: string;
}) {
  const last = history.at(-1);
  const isContinuation = last?.prefix === true;
  const message = {
    role: MessageRole.ASSISTANT,
    content: isContinuation ? `${last.content}${answer}` : answer
  };
  return [...isContinuation ? history.slice(0, -1) : history, message];
}
