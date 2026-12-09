import { installPrint, PrintOutcome, printPages } from "./print.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";

const window = {
  appWindow: {
    id: {
      value: 1n
    }
  }
};
const content = {
  title: "Report",
  pageCount: 1,
  draw() {}
};

test("printPages answers with how the dialog ended", async () => {
  const outcome = await printPages({
    window,
    content,
    host: async () => PrintOutcome.CANCELED
  });
  assert.equal(outcome, PrintOutcome.CANCELED);
});

test("print() opens one dialog at a time, between beforeprint and afterprint", async () => {
  const seen: string[] = [];
  const dialog = Promise.withResolvers<PrintOutcome>();
  const uninstall = installPrint({
    window,
    content,
    async host() {
      seen.push("dialog");
      return dialog.promise;
    }
  });
  for (const type of ["beforeprint", "afterprint"]) {
    globalThis.addEventListener(type, () => seen.push(type));
  }

  globalThis.print();
  globalThis.print();
  dialog.resolve(PrintOutcome.SUBMITTED);
  await setImmediate();
  assert.deepEqual(seen, ["beforeprint", "dialog", "afterprint"]);
  uninstall();
});
