import { shareTargetActivation } from "./share-target.ts";
import type { ShareOperationSource } from "./share-target.ts";
import { DataKind } from "#src/data-transfer/package/accept.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function fakeOperation({ log, readText = () => Promise.resolve("hello") }: {
  log: string[];
  readText?: () => Promise<string>;
}) {
  return {
    title: "A title",
    data: {
      has: kind => kind !== DataKind.file,
      readText,
      readUri: () => Promise.resolve("https://example.com/"),
      readFiles: () => Promise.reject(new Error("not offered"))
    },
    reportStarted: () => log.push("started"),
    reportDataRetrieved: () => log.push("retrieved"),
    reportCompleted: () => log.push("completed"),
    reportError: message => log.push(`error: ${message}`)
  } satisfies ShareOperationSource;
}

test("reads what the operation offers and reports completion", async () => {
  const log: string[] = [];
  const shared = await shareTargetActivation({ read: () => fakeOperation({ log }) });
  assert.equal(shared?.title, "A title");
  assert.equal(shared.text, "hello");
  assert.equal(shared.url, "https://example.com/");
  assert.deepEqual(shared.files, []);
  shared.reportCompleted();
  assert.deepEqual(log, ["started", "retrieved", "completed"]);
});

test("tells Windows when the data cannot be read", async () => {
  const log: string[] = [];
  const reading = shareTargetActivation({
    read: () => fakeOperation({
      log,
      readText: () => Promise.reject(new Error("gone"))
    })
  });
  await assert.rejects(reading, /gone/u);
  assert.deepEqual(log, ["started", "error: gone"]);
});

test("is undefined without a share, and outside a package", async () => {
  assert.equal(await shareTargetActivation({ read: () => undefined }), undefined);
  assert.equal(await shareTargetActivation(), undefined);
});
