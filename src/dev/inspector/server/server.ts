import { HttpMethod } from "#src/runtime/http-method.js";
import { DISCOVERY_FOLDER, INSPECT_PATH, LOOPBACK } from "./discovery.ts";
import type { InspectorAddress } from "./discovery.ts";
import { InspectKind, requestSchema, responseSchema } from "#src/dev/inspector/schema.js";
import type { InspectRequest, InspectResponse } from "#src/dev/inspector/schema.js";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { MessagePort } from "node:worker_threads";
import { z } from "zod";

const TOKEN_BYTES = 32;
const MAX_BODY_CHARACTERS = 1024;
const ANSWER_MILLISECONDS = 5000;
const OWNER_ONLY = 0o600;
const Status = {
  OK: 200,
  BAD_REQUEST: 400,
  FORBIDDEN: 403,
  NOT_FOUND: 404
} as const;

const replySchema = z.object({
  ticket: z.number(),
  response: responseSchema
});

function failure(message: string) {
  return {
    kind: InspectKind.ERROR,
    message
  };
}

// Requests to the window's thread, matched to their answers by a ticket.
function asker(port: MessagePort) {
  const waiting = new Map<number, (response: InspectResponse) => void>();
  let lastTicket = 0;
  port.on("message", message => {
    const reply = replySchema.safeParse(message);
    if (reply.success) {
      waiting.get(reply.data.ticket)?.(reply.data.response);
    }
  });
  return (request: InspectRequest) => new Promise<InspectResponse>(resolve => {
    lastTicket++;
    const ticket = lastTicket;
    const deadline = setTimeout(() => settle(failure("the window did not answer")), ANSWER_MILLISECONDS);
    function settle(response: InspectResponse) {
      clearTimeout(deadline);
      waiting.delete(ticket);
      resolve(response);
    }

    waiting.set(ticket, settle);
    port.postMessage({
      ticket,
      request
    });
  });
}

function reply({ response, status, body }: {
  response: ServerResponse;
  status: number;
  body: InspectResponse;
}) {
  response.writeHead(status, {
    "content-type": "application/json"
  });
  response.end(JSON.stringify(body));
}

// A browser page always names its Origin on a POST, and a rebound DNS name
// shows in Host: neither may reach the app, token or not.
function isAllowed({ request, host, token }: {
  request: IncomingMessage;
  host: string;
  token: string;
}) {
  const { headers } = request;
  const given = Buffer.from(headers.authorization ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  const isTokenRight = given.length === expected.length && timingSafeEqual(given, expected);
  return isTokenRight && headers.host === host && headers.origin === undefined;
}

async function requestOf(request: IncomingMessage) {
  let body = "";
  request.setEncoding("utf8");
  for await (const chunk of request) {
    body += String(chunk);
    const isTooLong = body.length > MAX_BODY_CHARACTERS;
    if (isTooLong) {
      return null;
    }
  }

  try {
    return requestSchema.safeParse(JSON.parse(body)).data ?? null;
  } catch {
    return null;
  }
}

/**
 * Listens on loopback only, and writes where (with this run's token) to the
 * user's temp folder; `close` removes both.
 */
export async function startInspectorServer({ port, root, folder = DISCOVERY_FOLDER }: {
  port: MessagePort;
  root: string;
  folder?: string;
}) {
  const ask = asker(port);
  const token = randomBytes(TOKEN_BYTES).toString("hex");
  let host = "";

  async function handle({ request, response }: {
    request: IncomingMessage;
    response: ServerResponse;
  }) {
    const isPermitted = isAllowed({
      request,
      host,
      token
    });
    if (!isPermitted) {
      reply({
        response,
        status: Status.FORBIDDEN,
        body: failure("forbidden")
      });
      return;
    }

    const isInspect = request.method === HttpMethod.POST && request.url === INSPECT_PATH;
    if (!isInspect) {
      reply({
        response,
        status: Status.NOT_FOUND,
        body: failure("not found")
      });
      return;
    }

    const question = await requestOf(request);
    if (question === null) {
      reply({
        response,
        status: Status.BAD_REQUEST,
        body: failure("malformed request")
      });
      return;
    }

    reply({
      response,
      status: Status.OK,
      body: await ask(question)
    });
  }

  const server = createServer((request, response) => {
    handle({
      request,
      response
    }).catch(() => response.destroy());
  });
  server.listen(0, LOOPBACK);
  await once(server, "listening");
  const bound = z.object({
    port: z.number()
  }).parse(server.address());
  host = `${LOOPBACK}:${bound.port}`;
  const address: InspectorAddress = {
    pid: process.pid,
    root,
    port: bound.port,
    token
  };
  const file = path.join(folder, `${process.pid}.json`);
  mkdirSync(folder, {
    recursive: true
  });
  writeFileSync(file, JSON.stringify(address), {
    mode: OWNER_ONLY
  });
  return {
    address,
    close() {
      rmSync(file, {
        force: true
      });
      server.closeAllConnections();
      server.close();
      port.close();
    }
  };
}
