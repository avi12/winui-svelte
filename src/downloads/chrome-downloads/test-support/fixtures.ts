import type { DownloadDelta } from "#src/downloads/download-types.js";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

const { Downloads } = await import("#src/downloads/chrome-downloads.js");

export const BODY = Buffer.from("0123456789".repeat(100));

export const POLL_ATTEMPTS = 200;

const POLL_MILLISECONDS = 10;

interface Exchange {
  request: IncomingMessage;
  response: ServerResponse;
}

/**
 *
 */
export interface Context {
  url: string;
  folder: string;
  downloads: InstanceType<typeof Downloads>;
  revealed: string[];
  deltas: DownloadDelta[];
}

/**
 *
 */
export async function withDownloads({ handler, run }: {
  handler: (exchange: Exchange) => void;
  run: (context: Context) => Promise<void>;
}) {
  const server = createServer((request, response) => handler({
    request,
    response
  }));
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const folder = await mkdtemp(path.join(tmpdir(), "chrome-downloads-"));
  const revealed: string[] = [];
  const downloads = new Downloads({
    directory: folder,
    reveal: location => revealed.push(location)
  });
  const deltas: DownloadDelta[] = [];
  downloads.onChanged.addListener(delta => deltas.push(delta));
  try {
    const address = server.address();
    const isTcp = address !== null && typeof address !== "string";
    assert.ok(isTcp);
    await run({
      url: `http://127.0.0.1:${address.port}/file.bin`,
      folder,
      downloads,
      revealed,
      deltas
    });
  } finally {
    server.close();
    server.closeAllConnections();
    await rm(folder, {
      recursive: true,
      force: true
    });
  }
}

/**
 *
 */
export function serveRanges({ request, response }: Exchange) {
  const range = /^bytes=(\d+)-$/.exec(request.headers.range ?? "");
  const start = range?.[1] === undefined ? 0 : Number(range[1]);
  const slice = BODY.subarray(start);
  const isWhole = range === null;
  if (isWhole) {
    response.writeHead(200, { "content-length": slice.length }).end(slice);
    return;
  }

  response.writeHead(206, {
    "content-length": slice.length,
    "content-range": `bytes ${start}-${BODY.length - 1}/${BODY.length}`
  }).end(slice);
}

/**
 *
 */
export function pause() {
  return new Promise(resolve => setTimeout(resolve, POLL_MILLISECONDS));
}

/**
 *
 */
export async function settled({ downloads, id }: {
  downloads: Context["downloads"];
  id: number;
}) {
  for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt += 1) {
    const [item] = await downloads.search({ id });
    const isDone = item !== undefined && (item.state !== "in_progress" || item.paused);
    if (isDone) {
      return item;
    }

    await pause();
  }

  throw new Error("The download did not settle");
}
