import { HttpMethod } from "#src/runtime/http-method.js";
import { DISCOVERY_FOLDER, discoverySchema, INSPECT_PATH, LOOPBACK } from "./server/discovery.ts";
import type { InspectorAddress } from "./server/discovery.ts";
import { responseSchema } from "./schema.ts";
import type { InspectRequest } from "./schema.ts";
import { readdirSync, readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import path from "node:path";

function isRunning(pid: number) {
  try {
    // Signal 0 only asks whether the process exists.
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * The apps of the current user that run with `startDev({ inspector: true })`.
 *
 * @returns Their addresses; one left behind by a process that ended is not listed.
 */
export function listInspectors({ folder = DISCOVERY_FOLDER }: { folder?: string } = {}) {
  let files: string[];
  try {
    files = readdirSync(folder);
  } catch {
    return [];
  }

  return files.flatMap(file => {
    try {
      const address = discoverySchema.parse(JSON.parse(readFileSync(path.join(folder, file), "utf8")));
      return isRunning(address.pid) ? [address] : [];
    } catch {
      return [];
    }
  });
}

/**
 * Asks a running app one question.
 *
 * @param options - The app, from `listInspectors`, and the question.
 * @returns The app's answer.
 */
export function inspectApp({ address, request }: {
  address: InspectorAddress;
  request: InspectRequest;
}) {
  return new Promise<ReturnType<typeof responseSchema.parse>>((resolve, reject) => {
    const outgoing = httpRequest({
      host: LOOPBACK,
      port: address.port,
      path: INSPECT_PATH,
      method: HttpMethod.POST,
      headers: {
        authorization: `Bearer ${address.token}`
      }
    }, incoming => {
      let body = "";
      incoming.setEncoding("utf8");
      incoming.on("data", chunk => {
        body += String(chunk);
      });
      incoming.on("end", () => {
        try {
          resolve(responseSchema.parse(JSON.parse(body)));
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
    });
    outgoing.on("error", reject);
    outgoing.end(JSON.stringify(request));
  });
}
