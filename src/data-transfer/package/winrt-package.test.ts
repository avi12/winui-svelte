import { clipboard } from "#src/data-transfer/services/clipboard.js";
import { FormatType } from "#src/data-transfer/data-transfer.js";
import { DataTransfer } from "#src/data-transfer/data-transfer.js";
import { nativeFileAt } from "./native-file.ts";
import { fillPackage, snapshotOf } from "./package-io.ts";
import { sourceOf, targetOf } from "./winrt-package.ts";
import { roInitialize } from "@microsoft/dynwinrt";
import { DataPackage } from "#winui/windows/application-model/data-transfer/DataPackage";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

// The mapping on the real WinRT classes, with no window: a DataPackage a
// drag source fills is read back through its view, as a drop target reads it.
// The clipboard test swaps the clipboard's text for its own and puts the
// original back, and does nothing when the clipboard holds anything but text
// or when another process (a clipboard manager) keeps it open for seconds.

const SINGLE_THREADED_APARTMENT = 0;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const SMALL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64"
);

// CLIPBRD_E_CANT_OPEN: OpenClipboard failed because another process holds it.
const CLIPBOARD_BUSY_CODE = /0x800401d0/iu;
// CO_E_NOTINITIALIZED: OLE writes need a single-threaded apartment, and under `bun test`
// every file shares one thread, which a library `roInitialize()` may have made multithreaded
const OLE_UNAVAILABLE_CODE = /0x800401f0/iu;
const CLIPBOARD_RETRY_MILLISECONDS = 100;
const CLIPBOARD_BUSY_SECONDS = 5;
const MILLISECONDS_PER_SECOND = 1000;

roInitialize(SINGLE_THREADED_APARTMENT);

function isClipboardBusy(error: unknown) {
  return error instanceof Error && CLIPBOARD_BUSY_CODE.test(error.message);
}

function isOleUnavailable(error: unknown) {
  return error instanceof Error && OLE_UNAVAILABLE_CODE.test(error.message);
}

async function whenClipboardOpens<T>(action: () => T | Promise<T>) {
  const deadline = Date.now() + CLIPBOARD_BUSY_SECONDS * MILLISECONDS_PER_SECOND;
  for (;;) {
    try {
      return await action();
    } catch (error) {
      const isRetryable = isClipboardBusy(error) && Date.now() < deadline;
      if (!isRetryable) {
        throw error;
      }

      await sleep(CLIPBOARD_RETRY_MILLISECONDS);
    }
  }
}

test("a package a source fills reads back through its view as a target reads it", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "winui-svelte-package-"));
  try {
    const filePath = path.join(folder, "note.txt");
    const picturePath = path.join(folder, "pixel.png");
    await writeFile(filePath, "file body");
    await writeFile(picturePath, SMALL_PNG);
    const transfer = new DataTransfer();
    transfer.setData(FormatType.text, "hello");
    transfer.setData(FormatType.html, "<b>hello</b>");
    transfer.setData(FormatType.uri, "https://example.com/page");
    transfer.setData("application/x-winui-svelte", "custom");
    transfer.addFile(nativeFileAt(filePath));
    transfer.addFile(nativeFileAt(folder));
    transfer.bitmap = nativeFileAt(picturePath);
    const data = new DataPackage();
    await fillPackage({
      transfer,
      target: targetOf(data)
    });

    const snapshot = await snapshotOf({
      source: sourceOf(data.getView()),
      customFormats: ["application/x-winui-svelte"]
    });
    assert.equal(snapshot.strings.get(FormatType.text), "hello");
    assert.equal(snapshot.strings.get(FormatType.html), "<b>hello</b>");
    assert.equal(snapshot.strings.get(FormatType.uri), "https://example.com/page");
    assert.equal(snapshot.strings.get("application/x-winui-svelte"), "custom");
    const names = snapshot.files.map(file => file.name);
    assert.ok(names.includes("note.txt"));
    assert.ok(names.includes(path.basename(folder)));
    const picture = snapshot.files.find(file => file.path === "");
    assert.equal(picture?.type, "image/png");
    assert.deepEqual([...(await picture?.bytes() ?? []).subarray(0, PNG_SIGNATURE.length)], PNG_SIGNATURE);
    assert.ok(snapshot.types.includes("Files"));
  } finally {
    await rm(folder, {
      recursive: true,
      force: true
    });
  }
});

test("the clipboard round trip returns the text it was given, and the original is put back", async context => {
  let types: string[];
  try {
    types = await whenClipboardOpens(() => clipboard.types());
  } catch (error) {
    if (isClipboardBusy(error)) {
      context.skip("another process keeps the clipboard open; it is left alone");
      return;
    }

    throw error;
  }

  const isTextOnly = types.every(type => type === FormatType.text);
  if (!isTextOnly) {
    context.skip("the clipboard holds something other than text; it is left alone");
    return;
  }

  const original = await whenClipboardOpens(() => clipboard.readText());
  const hasText = types.length > 0;
  try {
    await whenClipboardOpens(() => clipboard.writeText("winui-svelte clipboard test"));
  } catch (error) {
    if (isOleUnavailable(error)) {
      context.skip("this thread is a multithreaded apartment, where OLE cannot write the clipboard");
      return;
    }

    throw error;
  }

  try {
    assert.equal(await whenClipboardOpens(() => clipboard.readText()), "winui-svelte clipboard test");
    await whenClipboardOpens(() => clipboard.write({
      text: "plain",
      html: "<i>rich</i>"
    }));
    assert.equal(await whenClipboardOpens(() => clipboard.readHtml()), "<i>rich</i>");
    const read = await whenClipboardOpens(() => clipboard.read());
    assert.equal(read.getData(FormatType.text), "plain");
  } finally {
    if (hasText) {
      await whenClipboardOpens(() => clipboard.writeText(original));
    } else {
      await whenClipboardOpens(() => clipboard.clear());
    }
  }
});
