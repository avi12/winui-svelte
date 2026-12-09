// A client for the Svelte language server, the one VS Code's Svelte extension
// runs: it opens files the way the editor does and asks for what the editor
// shows (diagnostics and inlay hints). Set EDITOR_CHECK_DEBUG to see the
// server's own log.

import type { Json } from "#src/messaging/json.js";
import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { existsSync, readFileSync, rmdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { completionSchema, configurationRequestSchema, hoverSchema, inlayHintSchema, messageSchema, publishedSchema } from "#scripts/editor/language-protocol.ts";
import type { Diagnostic, Message } from "#scripts/editor/language-protocol.ts";
import { clearFolder, configuration, fileKey, mirror, uriKey, WORKSPACE_FOLDER } from "#scripts/editor/server-workspace.ts";

export type { InlayHint } from "#scripts/editor/language-protocol.ts";

const HEADER_SEPARATOR = "\r\n\r\n";

const contentLengthPattern = /Content-Length: (\d+)/i;

// The server publishes a file's diagnostics more than once (Svelte's first,
// TypeScript's after); it has settled when nothing new arrives for this long.
const SETTLE_MILLISECONDS = 4000;

const POLL_MILLISECONDS = 250;

const SETTLE_TIMEOUT_MILLISECONDS = 300_000;

function sleep(milliseconds: number) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

export class LanguageServer {
  private readonly server: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<number, (result: Json | undefined) => void>();
  private readonly diagnostics = new Map<string, Diagnostic[]>();
  private nextId = 1;
  private buffer = Buffer.alloc(0);
  private lastPublish = Date.now();
  private exitCode: number | null | undefined;
  private readonly mirrors = new Map<string, string>();

  constructor(fromFolder: string) {
    const serverPath = createRequire(pathToFileURL(`${fromFolder}/`)).resolve("svelte-language-server/bin/server.js");
    this.server = spawn(process.execPath, [serverPath, "--stdio"], { stdio: ["pipe", "pipe", "pipe"] });
    this.server.stdout.on("data", (chunk: Buffer) => this.receive(chunk));
    this.server.stderr.on("data", (chunk: Buffer) => {
      if (process.env["EDITOR_CHECK_DEBUG"]) {
        process.stderr.write(chunk);
      }
    });
    this.server.on("exit", code => {
      this.exitCode = code;
    });
  }

  /**
   * Starts the server on a scratch workspace that mirrors each of `folders`;
   * the methods below take the real paths and map them in.
   */
  async start(folders: string[]) {
    clearFolder(WORKSPACE_FOLDER);
    for (const [iFolder, folder] of folders.entries()) {
      const mirrored = path.join(WORKSPACE_FOLDER, `${iFolder}-${path.basename(folder)}`);
      mirror({
        source: folder,
        target: mirrored
      });
      this.mirrors.set(folder, mirrored);
    }

    const rootUri = pathToFileURL(WORKSPACE_FOLDER).href;
    const params = {
      processId: process.pid,
      rootUri,
      workspaceFolders: [{
        uri: rootUri,
        name: "root"
      }],
      capabilities: {
        textDocument: {
          publishDiagnostics: {},
          inlayHint: {},
          completion: {},
          hover: {}
        },
        workspace: {
          configuration: true
        }
      },
      initializationOptions: {
        configuration: Object.fromEntries(configuration)
      }
    };
    await this.request({
      method: "initialize",
      params
    });
    this.notify({
      method: "initialized",
      params: {}
    });
  }

  // The scratch path the server knows a real file by.
  private inWorkspace(file: string) {
    for (const [folder, mirrored] of this.mirrors) {
      const relative = path.relative(folder, file);
      const isInside = !relative.startsWith("..") && !path.isAbsolute(relative);
      if (isInside) {
        return path.join(mirrored, relative);
      }
    }

    throw new Error(`${file} is in none of the folders the server was started on.`);
  }

  open(file: string) {
    const params = {
      textDocument: {
        uri: pathToFileURL(this.inWorkspace(file)).href,
        languageId: "svelte",
        version: 1,
        text: readFileSync(file, "utf8")
      }
    };
    this.notify({
      method: "textDocument/didOpen",
      params
    });
  }

  // Waits until every opened file has diagnostics and none arrived lately.
  async settle(files: string[]) {
    const deadline = Date.now() + SETTLE_TIMEOUT_MILLISECONDS;
    while (Date.now() < deadline) {
      const hasExited = this.exitCode !== undefined;
      if (hasExited) {
        throw new Error(`The Svelte language server exited (${String(this.exitCode)}).`);
      }

      const hasEveryFile = files.every(file => this.diagnostics.has(fileKey(this.inWorkspace(file))));
      const isSettled = hasEveryFile && Date.now() - this.lastPublish > SETTLE_MILLISECONDS;
      if (isSettled) {
        return;
      }

      await sleep(POLL_MILLISECONDS);
    }

    throw new Error("The Svelte language server did not finish checking in time.");
  }

  diagnosticsOf(file: string) {
    return this.diagnostics.get(fileKey(this.inWorkspace(file))) ?? [];
  }

  async inlayHintsOf(file: string) {
    const lineCount = readFileSync(file, "utf8").split("\n").length;
    const params = {
      textDocument: {
        uri: pathToFileURL(this.inWorkspace(file)).href
      },
      range: {
        start: {
          line: 0,
          character: 0
        },
        end: {
          line: lineCount,
          character: 0
        }
      }
    };
    const hints = await this.request({
      method: "textDocument/inlayHint",
      params
    });
    return z.array(inlayHintSchema).nullable().parse(hints) ?? [];
  }

  private requestAt({ method, file, line, character }: {
    method: string;
    file: string;
    line: number;
    character: number;
  }) {
    return this.request({
      method,
      params: {
        textDocument: {
          uri: pathToFileURL(this.inWorkspace(file)).href
        },
        position: {
          line,
          character
        }
      }
    });
  }

  // The labels the editor offers at a position (zero-based line and character).
  async completionsAt({ file, line, character }: {
    file: string;
    line: number;
    character: number;
  }) {
    const answer = completionSchema.parse(
      await this.requestAt({
        method: "textDocument/completion",
        file,
        line,
        character
      })
    ) ?? [];
    const items = Array.isArray(answer) ? answer : answer.items;
    return items.map(item => item.label);
  }

  // The documentation the editor shows on hover at a position (zero-based
  // line and character), as one text; empty where there is none.
  async hoverAt({ file, line, character }: {
    file: string;
    line: number;
    character: number;
  }) {
    const answer = hoverSchema.parse(
      await this.requestAt({
        method: "textDocument/hover",
        file,
        line,
        character
      })
    );
    const contents = answer?.contents ?? [];
    const parts = Array.isArray(contents) ? contents : [contents];
    return parts.map(part => typeof part === "string" ? part : part.value).join("\n");
  }

  stop() {
    this.server.kill();

    if (existsSync(WORKSPACE_FOLDER)) {
      clearFolder(WORKSPACE_FOLDER);
      rmdirSync(WORKSPACE_FOLDER);
    }
  }

  private request({ method, params }: {
    method: string;
    params: Json;
  }) {
    const id = this.nextId;
    this.nextId++;
    this.send({
      id,
      method,
      params
    });
    return new Promise(resolve => this.pending.set(id, resolve));
  }

  private notify({ method, params }: {
    method: string;
    params: Json;
  }) {
    this.send({
      method,
      params
    });
  }

  private send(message: Message) {
    const body = Buffer.from(
      JSON.stringify({
        jsonrpc: "2.0",
        ...message
      }), "utf8"
    );
    this.server.stdin.write(`Content-Length: ${body.length}${HEADER_SEPARATOR}`);
    this.server.stdin.write(body);
  }

  private receive(chunk: Buffer) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (true) {
      const headerEnd = this.buffer.indexOf(HEADER_SEPARATOR);
      const hasHeader = headerEnd >= 0;
      if (!hasHeader) {
        return;
      }

      const length = Number(contentLengthPattern.exec(this.buffer.subarray(0, headerEnd).toString())?.[1] ?? 0);
      const bodyStart = headerEnd + HEADER_SEPARATOR.length;
      const isComplete = this.buffer.length >= bodyStart + length;
      if (!isComplete) {
        return;
      }

      const text = this.buffer.subarray(bodyStart, bodyStart + length).toString("utf8");
      this.buffer = this.buffer.subarray(bodyStart + length);
      this.handle(messageSchema.parse(JSON.parse(text)));
    }
  }

  private handle(message: Message) {
    const resolve = message.id === undefined ? undefined : this.pending.get(message.id);
    const isResponse = resolve !== undefined && message.method === undefined;
    if (isResponse) {
      this.pending.delete(message.id ?? 0);
      resolve(message.result);
      return;
    }

    const isPublishedDiagnostics = message.method === "textDocument/publishDiagnostics";
    if (isPublishedDiagnostics) {
      const published = publishedSchema.parse(message.params);
      this.diagnostics.set(uriKey(published.uri), published.diagnostics);
      this.lastPublish = Date.now();
      return;
    }

    const isServerRequest = message.id !== undefined && message.method !== undefined;
    if (!isServerRequest) {
      return;
    }

    // The editor's settings, and no answer to the rest (progress, watchers).
    const isConfiguration = message.method === "workspace/configuration";
    const result = isConfiguration
      ? configurationRequestSchema.parse(message.params).items.map(item => configuration.get(item.section ?? "") ?? {})
      : null;
    this.send({
      id: message.id,
      result
    });
  }
}
