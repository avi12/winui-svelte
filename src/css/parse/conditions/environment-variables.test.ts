import { replaceEnvironmentVariables } from "./environment-variables.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("an inset a window does not have is 0px, alone and inside calc(), whatever its fallback", () => {
  assert.equal(replaceEnvironmentVariables("env(safe-area-inset-top)"), "0px");
  assert.equal(replaceEnvironmentVariables("calc(8px + env(safe-area-inset-left, 4px))"), "calc(8px + 0px)");
  assert.equal(replaceEnvironmentVariables("env(safe-area-max-inset-bottom)"), "0px");
  assert.equal(replaceEnvironmentVariables("env(keyboard-inset-height, 10px)"), "0px");
});

test("the text scale is 1: WinUI scales text itself", () => {
  assert.equal(replaceEnvironmentVariables("calc(14px * env(preferred-text-scale, 2))"), "calc(14px * 1)");
});

test("a name the window does not define gives its fallback, which may be another env()", () => {
  assert.equal(replaceEnvironmentVariables("env(titlebar-area-height, 32px)"), "32px");
  assert.equal(replaceEnvironmentVariables("env(viewport-segment-width 0 0, 10px)"), "10px");
  assert.equal(replaceEnvironmentVariables("env(--mine, env(safe-area-inset-top, 1px))"), "0px");
  assert.equal(replaceEnvironmentVariables("env(--mine, 1px, 2px)"), "1px, 2px");
});

test("a name with no fallback stays, for its reason to be reported", () => {
  assert.equal(replaceEnvironmentVariables("env(titlebar-area-height)"), "env(titlebar-area-height)");
});

test("text that only looks like one is left alone", () => {
  assert.equal(replaceEnvironmentVariables("\"env(safe-area-inset-top)\""), "\"env(safe-area-inset-top)\"");
  assert.equal(replaceEnvironmentVariables("var(--env(x))"), "var(--env(x))");
});
