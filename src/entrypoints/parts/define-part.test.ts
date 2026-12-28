import { definePart, PartStopReason } from "./define-part.ts";
import type { PartStartContext } from "./define-part.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.__WINUI_DEV__ = true;

class Database {
  isOpen = true;

  close() {
    this.isOpen = false;
    return { reused: true };
  }
}

// What tsc proves here is that an app needs no assertion: `stop` knows what
// `start` made, awaited, and a `start` may name the values it uses
test("stop is typed by what start makes, and start by the values it names", async () => {
  const database = new Database();
  const storage = definePart({
    name: "storage",
    start: () => Promise.resolve(database),
    stop: opened => opened.close()
  });
  const tray = definePart({
    name: "tray",
    uses: ["storage"],
    start: ({ uses }: PartStartContext<{ readonly storage: Database }>) => uses.storage.isOpen,
    // @ts-expect-error the value is a boolean, not a database
    stop: isShown => isShown.close()
  });
  const context = {
    previous: undefined,
    args: [],
    isDev: true
  };
  assert.equal(
    tray.start({
      ...context,
      uses: {
         storage: database 
      }
    }), true
  );
  const opened = await storage.start({
    ...context,
    uses: {}
  });
  assert.deepEqual(storage.stop?.(opened, { reason: PartStopReason.RESTART }), { reused: true });
  assert.equal(database.isOpen, false);
});
