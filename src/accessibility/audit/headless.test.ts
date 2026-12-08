import { registerSvelte } from "#src/vite/runtime/loader.js";
import assert from "node:assert/strict";
import { test } from "node:test";

registerSvelte();
const { auditComponent } = await import("./headless.ts");
const { default: Unnamed } = await import("./testing/Unnamed.fixture.svelte");

test("an unnamed button and input are found without a window", () => {
  const findings = auditComponent({
    component: Unnamed,
    props: {
      isFixed: false
    }
  });
  assert.deepEqual(findings.map(finding => finding.ruleId), ["unlabeled-input", "unnamed-button"]);
  assert.equal(findings[1]?.path, "Element[0]/StackPanel[0]/Button[1]");
});

test("the fixed form passes", () => {
  const findings = auditComponent({
    component: Unnamed,
    props: {
      isFixed: true
    }
  });
  assert.deepEqual(findings, []);
});

const { default: Components } = await import("./testing/Components.fixture.svelte");

test("an unnamed generated Button and TextBox are found", () => {
  const findings = auditComponent({
    component: Components,
    props: {
      isFixed: false
    }
  });
  assert.deepEqual(findings.map(finding => finding.ruleId), ["unlabeled-input", "unnamed-button"]);
});

test("a generated Button with automationName and a TextBox with placeholderText pass", () => {
  const findings = auditComponent({
    component: Components,
    props: {
      isFixed: true
    }
  });
  assert.deepEqual(findings, []);
});
