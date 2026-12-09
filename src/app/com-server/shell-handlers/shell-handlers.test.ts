import { previewAnswer, PreviewKind } from "./preview-handler.ts";
import { thumbnailAnswer } from "./thumbnail-handler.ts";
import { parseWidgetRequest } from "#src/app/com-server/widgets/widget-protocol.js";
import { widgetAnswer } from "#src/app/com-server/widgets/widget-provider.js";
import type { WidgetUpdate } from "#src/app/com-server/widgets/widget-publish.js";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";

test("widget fields are unescaped", () => {
  assert.deepEqual(parseWidgetRequest(["action", "w", "d", "go", String.raw`a\tb\nc\r\\t`, ""]), {
    kind: "action",
    widgetId: "w",
    definitionId: "d",
    verb: "go",
    data: "a\tb\nc\r\\t",
    customState: ""
  });
});

test("malformed widget requests throw", () => {
  for (const fields of [["create", "w", "d", "huge"], ["delete", "w"], ["action", "w"], ["nope", "w"], ["deactivate"], ["customize", "w", "d", "small"], ["error", "w", "d", "huge", "{}"]]) {
    assert.throws(() => parseWidgetRequest(fields), /malformed/u);
  }
});

test("widget content is published after the reply", async () => {
  const published: WidgetUpdate[] = [];
  const deleted: string[] = [];
  const answer = widgetAnswer({
    content: ({ size }) => ({
      template: "t",
      data: size,
      customState: "s"
    }),
    onDelete({ customState }) {
      deleted.push(customState);
    },
    publish(update) {
      published.push(update);
    }
  });
  assert.equal(answer(["create", "w", "d", "small"]), "ok");
  assert.equal(published.length, 0);
  assert.equal(answer(["delete", "w", "kept"]), "ok");
  assert.equal(answer(["deactivate", "w"]), "ok");
  await nextTurn();
  assert.deepEqual(published, [{
    widgetId: "w",
    template: "t",
    data: "small",
    customState: "s"
  }]);
  assert.deepEqual(deleted, ["kept"]);
});

test("previews and thumbnails are written to the output file", async context => {
  const folder = await mkdtemp(path.join(tmpdir(), "shell-handlers-"));
  context.after(() => rm(folder, {
    recursive: true,
    force: true
  }));
  const out = path.join(folder, "out");
  const text = previewAnswer(() => ({
    kind: PreviewKind.TEXT,
    text: "hello"
  }));
  assert.equal(await text(["preview", "in", out]), "text");
  assert.equal(await readFile(out, "utf8"), "hello");
  const png = Uint8Array.of(1, 2, 3);
  const thumbnail = thumbnailAnswer(({ size }) => size === 96 ? png : undefined);
  assert.equal(await thumbnail(["thumbnail", "in", out, "96"]), "image");
  assert.deepEqual(new Uint8Array(await readFile(out)), png);
  const none = path.join(folder, "none");
  assert.equal(await thumbnail(["thumbnail", "in", none, "32"]), "none");
  assert.equal(await previewAnswer(() => undefined)(["preview", "in", none]), "none");
  assert.equal(existsSync(none), false);
  await assert.rejects(thumbnail(["thumbnail", "in", out, "x"]));
});
