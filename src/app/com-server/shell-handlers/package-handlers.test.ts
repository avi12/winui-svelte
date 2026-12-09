import { CLIENT, dist, POLL_MILLISECONDS, run, throwawayPackage } from "#src/app/com-server/test-support/throwaway-package.js";
import { ExtensionKind, WidgetSize } from "#src/vite/msix/options.js";
import type { AppIdentityOptions } from "#src/vite/msix/options.js";
import { registerAppIdentity } from "#src/vite/msix/package.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// Registers a throwaway sparse package for the current user (Developer Mode)
// with a widget provider, a thumbnail handler and a preview handler, and
// drives each as Windows does, from a closed app and without any visible
// window. Needs what `com-server.test.ts` needs.

const TIMEOUT_MILLISECONDS = 240_000;
const THUMBNAIL_COLOR = "1e90c8";
const THUMBNAIL_SIDE = 64;
// The board's stand-in has a package of its own, as the real board does: only a
// packaged client finds the proxies of every provider interface
async function registerBoard({ scratch, identity }: {
  scratch: string;
  identity: Omit<AppIdentityOptions, "executableName" | "extensions">;
}) {
  const folder = path.join(scratch, "board");
  const name = `${identity.identity.name}.Board`;
  const { executablePath } = await registerAppIdentity({
    ...identity,
    appDirectory: folder,
    identity: {
      ...identity.identity,
      name
    },
    executableName: "board.exe",
    runtimeExecutable: CLIENT,
    extensions: [
      {
        kind: ExtensionKind.WIDGET_PROVIDER,
        id: randomUUID(),
        definitions: [
          {
            id: "unused",
            displayName: "Unused",
            description: "Declares the board's proxies",
            sizes: [WidgetSize.MEDIUM],
            allowsMultiple: false
          }
        ]
      }
    ]
  });
  const msix = `<msix xmlns="urn:schemas-microsoft-com:msix.v1" publisher="${identity.identity.publisher}" packageName="${name}" applicationId="App"/>`;
  writeFileSync(`${executablePath}.manifest`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0"><assemblyIdentity type="win32" name="board" version="1.0.0.0"/>${msix}</assembly>`);
  return executablePath;
}

// The app: logs what reaches it, and ends when the test writes `stop`.
function appSource({ widgetId, previewId, thumbnailId }: {
  widgetId: string;
  previewId: string;
  thumbnailId: string;
}) {
  return `
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { serveWidgetProvider } from ${dist("widgets/widget-provider.js")};
import { servePreviewHandler } from ${dist("shell-handlers/preview-handler.js")};
import { serveThumbnailHandler } from ${dist("shell-handlers/thumbnail-handler.js")};

const here = import.meta.dirname;
const log = line => appendFileSync(path.join(here, "log.txt"), line + "\\n");
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const frame = Buffer.alloc(body.length + 8);
  frame.writeUInt32BE(data.length);
  body.copy(frame, 4);
  frame.writeUInt32BE(crc32(body), body.length + 4);
  return frame;
}
function solidPng() {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(${THUMBNAIL_SIDE});
  header.writeUInt32BE(${THUMBNAIL_SIDE}, 4);
  header.set([8, 2], 8);
  const row = Buffer.from("00" + "${THUMBNAIL_COLOR}".repeat(${THUMBNAIL_SIDE}), "hex");
  const rows = Buffer.concat(Array(${THUMBNAIL_SIDE}).fill(row));
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0))
  ]);
}
serveWidgetProvider({
  classId: "${widgetId}",
  content(request) {
    log(["content", request.kind, request.widgetId, request.definitionId, request.size].join(" "));
    return { template: "{}", data: "{}", customState: "" };
  },
  publish: update => log("publish " + update.widgetId),
  onCustomize(request) {
    log(["customize", request.widgetId, request.definitionId, request.size, request.customState].join(" "));
    return { template: "{}", data: "{}", customState: request.customState };
  },
  onMessage: request => log("message " + request.widgetId + " " + request.message),
  onAnalytics: request => log("analytics " + request.widgetId + " " + request.analyticsJson),
  onError: request => log("error " + request.widgetId + " " + request.errorJson),
  onDelete: request => log("delete " + request.widgetId + " " + request.customState)
});
serveThumbnailHandler({
  classId: "${thumbnailId}",
  thumbnail({ path: file }) {
    log("thumbnail " + readFileSync(file, "utf8"));
    return solidPng();
  }
});
servePreviewHandler({
  classId: "${previewId}",
  preview(file) {
    log("preview " + path.extname(file));
    return { kind: "text", text: "previewed " + readFileSync(file, "utf8") };
  }
});
log("started " + process.pid);
process.on("exit", () => log("exit " + process.pid));
setInterval(() => {
  if (existsSync(path.join(here, "stop"))) {
    process.exit(0);
  }
}, ${POLL_MILLISECONDS});
`;
}

test("a widget, a thumbnail and a preview reach the app, starting it when closed", {
  skip: process.platform !== "win32" || !existsSync(CLIENT),
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  const app = throwawayPackage();
  const { scratch, folder, logged, identity } = app;
  const widgetId = randomUUID();
  const previewId = randomUUID();
  const thumbnailId = randomUUID();
  const fileType = `.wst${randomUUID().slice(0, 8)}`;
  const client = async (parameters: string[]) => {
    const { stdout } = await run(CLIENT, parameters, { windowsHide: true });
    return stdout.trim();
  };
  // Closes the app, so that the next scenario has to start it again
  async function close() {
    const stop = path.join(folder, "stop");
    writeFileSync(stop, "");
    const [, id] = (await logged("started ")).split(" ");
    await logged(`exit ${id}`);
    rmSync(stop);
    context.diagnostic(app.log());
    rmSync(path.join(folder, "log.txt"));
  }
  try {
    await registerAppIdentity({
      ...identity,
      executableName: "shell-test.exe",
      parameters: "main.mjs",
      extensions: [
        {
          kind: ExtensionKind.WIDGET_PROVIDER,
          id: widgetId,
          definitions: [
            {
              id: "test-definition",
              displayName: "Test widget",
              description: "A throwaway widget",
              sizes: [WidgetSize.MEDIUM],
              allowsMultiple: false,
              isCustomizable: true
            }
          ]
        },
        {
          kind: ExtensionKind.PREVIEW_HANDLER,
          id: previewId,
          fileTypes: [fileType]
        },
        {
          kind: ExtensionKind.THUMBNAIL_HANDLER,
          id: thumbnailId,
          fileTypes: [fileType]
        }
      ]
    });
    const source = appSource({
      widgetId,
      previewId,
      thumbnailId
    });
    writeFileSync(path.join(folder, "main.mjs"), source);

    const board = await registerBoard({
      scratch,
      identity
    });
    await run(board, [widgetId, "widget"], { windowsHide: true });
    await logged("delete ");
    const calls = app.log().split("\n").filter(line => /^(?:content|publish|customize|message|analytics|error|delete) /u.test(line));
    assert.deepEqual(calls, [
      "content create test-widget test-definition medium",
      "publish test-widget",
      "customize test-widget test-definition medium kept state",
      "publish test-widget",
      "message test-widget from the page",
      'analytics test-widget {"seen":1}',
      'error test-widget {"failed":true}',
      "delete test-widget kept state"
    ]);
    await close();

    const file = path.join(scratch, `file${fileType}`);
    writeFileSync(file, "the file's text");
    const thumbnail = await client([thumbnailId, "shell-thumbnail", file]);
    assert.match(thumbnail, new RegExp(`^\\d+x\\d+ ${THUMBNAIL_COLOR}$`, "u"));
    assert.equal(await logged("thumbnail "), "thumbnail the file's text");
    await close();

    const preview = await client([previewId, "preview", file]);
    assert.equal(preview.replaceAll("\r", ""), "shown previewed the file's text\nchild after unload false");
    assert.equal(await logged("preview "), `preview ${fileType}`);
  } finally {
    context.diagnostic(app.log());
    assert.equal(await app.remove([fileType]), "0");
  }
});
