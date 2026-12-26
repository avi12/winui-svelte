import { SystemErrorCode } from "#src/runtime/system-error-code.js";
import { REMOVE_REQUEST, UPDATE_REQUEST } from "./protocol.ts";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { connect } from "node:net";
import { text } from "node:stream/consumers";
import { z } from "zod";

const PIPE_PREFIX = "\\\\.\\pipe\\winui-svelte-tray-dev-";
const HASH_CHARACTERS = 16;
// Nothing listens: no dev tray of this app runs.
const ABSENT_CODES = new Set<string>([SystemErrorCode.NOT_FOUND, SystemErrorCode.CONNECTION_REFUSED]);

const replySchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true) }),
  z.object({
    ok: z.literal(false),
    error: z.string()
  })
]);

/** A tray's reply, checked: what comes over a pipe or a process channel is loose data. */
export function parseTrayReply(value: unknown) {
  return replySchema.parse(value);
}

/**
 * The pipe of the dev tray built into `outDirectory`: one per app, the same
 * for every dev server, so a new server finds the tray an earlier one started.
 * @param outDirectory The folder of the dev tray's bundle.
 */
export function trayPipeName(outDirectory: string) {
  const hash = createHash("sha256").update(outDirectory.toLowerCase()).digest("hex");
  return `${PIPE_PREFIX}${hash.slice(0, HASH_CHARACTERS)}`;
}

function isAbsent(error: unknown) {
  return error instanceof Error && "code" in error && ABSENT_CODES.has(String(error.code));
}

async function ask({ pipeName, request }: {
  readonly pipeName: string;
  readonly request: string;
}) {
  const socket = connect(pipeName);
  try {
    await once(socket, "connect");
  } catch (error) {
    if (isAbsent(error)) {
      return null;
    }

    throw error;
  }

  socket.write(request);
  return parseTrayReply(JSON.parse(await text(socket)));
}

/**
 * Asks the running dev tray to load its entrypoint again.
 * @param pipeName The tray's pipe.
 * @returns Its reply, or null when no tray listens.
 */
export function requestTrayUpdate(pipeName: string) {
  return ask({
    pipeName,
    request: UPDATE_REQUEST
  });
}

/**
 * Asks the running dev tray to take its icons away and end.
 * @param pipeName The tray's pipe.
 * @returns Its reply, or null when no tray listens.
 */
export function requestTrayRemoval(pipeName: string) {
  return ask({
    pipeName,
    request: REMOVE_REQUEST
  });
}
