import { controlPipePrefix, PartControlCommand, PendingPartOutcome } from "#src/dev/kernel/protocol.js";
import type { PartControlRequest } from "#src/dev/kernel/protocol.js";
import { readdirSync } from "node:fs";
import { connect } from "node:net";
import path from "node:path";
import type { RunOptions } from "./run.ts";
import { z } from "zod";

const PIPE_FOLDER = "\\\\.\\pipe\\";
const ANSWER_LIMIT_MILLISECONDS = 30_000;

const answerSchema = z.object({
  error: z.string().optional(),
  outcome: z.string().optional(),
  parts: z.array(
           z.object({
    group: z.string(),
    name: z.string(),
    rerun: z.string(),
    status: z.string(),
    reason: z.string().optional()
  })
         ).optional()
});

type ListedPart = NonNullable<z.infer<typeof answerSchema>["parts"]>[number];

// The control pipes of the processes of this app's dev run that have parts
function controlPipes(root: string) {
  const prefix = path.basename(controlPipePrefix(root));
  return readdirSync(PIPE_FOLDER).filter(name => name.startsWith(`${prefix}-`)).map(name => `${PIPE_FOLDER}${name}`);
}

function ask({ pipe, request }: {
  readonly pipe: string;
  readonly request: PartControlRequest;
}) {
  return new Promise<z.infer<typeof answerSchema>>((resolve, reject) => {
    const socket = connect(pipe);
    let received = "";
    socket.setEncoding("utf8");
    socket.setTimeout(ANSWER_LIMIT_MILLISECONDS, () => socket.destroy(new Error(`${pipe} did not answer`)));
    socket.once("connect", () => socket.write(`${JSON.stringify(request)}\n`));
    socket.on("data", (chunk: string) => {
      received += chunk;
    });
    socket.once("error", reject);
    socket.once("close", () => {
      try {
        resolve(answerSchema.parse(JSON.parse(received)));
      } catch {
        reject(new Error(`${pipe} sent no answer`));
      }
    });
  });
}

function lineOf(part: ListedPart) {
  const reason = part.reason === undefined ? "" : ` (${part.reason})`;
  return `${part.group}/${part.name}  ${part.status}${reason}  rerun: ${part.rerun}`;
}

/**
 * `winui part`: lists the parts of the running dev, or runs one, pending or not. The processes of the run that have parts serve a control pipe each.
 *
 * @param options - The app's folder and the words after the verb: nothing to list, or a part's name.
 * @returns What was found or done, as lines.
 */
export async function partCommand({ root, args }: RunOptions) {
  const pipes = controlPipes(root);
  if (pipes.length === 0) {
    throw new Error("No dev run with parts is running for this folder; start `winui dev` first");
  }

  const [name] = args;
  if (name === undefined) {
    const answers = await Promise.all(
                            pipes.map(pipe => ask({
      pipe,
      request: {
         command: PartControlCommand.LIST 
      }
    }))
                          );
    const lines = answers.flatMap(answer => (answer.parts ?? []).map(lineOf));
    return lines.length === 0 ? "no parts" : lines.join("\n");
  }

  for (const pipe of pipes) {
    const answer = await ask({
      pipe,
      request: {
        command: PartControlCommand.RUN,
        name
      }
    });
    if (answer.error !== undefined) {
      throw new Error(answer.error);
    }

    if (answer.outcome === PendingPartOutcome.RAN) {
      return `part ${name} ran`;
    }

    if (answer.outcome === PendingPartOutcome.RAN_NOT_PENDING) {
      return `part ${name} ran (it was not pending)`;
    }
  }

  throw new Error(`No part named ${name}; \`winui part\` lists the parts`);
}
