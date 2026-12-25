import { defineBackground, defineWindow } from "./define-entrypoints.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.__WINUI_DEV__ = false;

test("the declarations carry their kind and keep the options", () => {
  const background = defineBackground({ main() {} });
  const window = defineWindow({
     title: "Demo",
     width: 480 
  });
  assert.equal(background.kind, "background");
  assert.deepEqual({ ...window }, {
     title: "Demo",
     width: 480,
     kind: "window" 
  });
});
