import { computeDeclarations, resolveBuiltVariable } from "#src/css/translate/engine/cascade.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { lowerDeclarations } from "#src/css/translate/properties.js";
import type { WriteSeam } from "#src/css/translate/engine/property-kit.js";
import { formatDiagnostic, translateStyleSheet } from "#src/css/translate/translate.js";
import { viewTransitionGroups } from "./view-transition-properties.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const resources = loadWinuiCatalogue();

function lower(declarations: string) {
  const translation = translateStyleSheet({
    file: "t.svelte",
    css: `border.t { ${declarations} }`,
    resources
  });
  const errors = translation.diagnostics.map(formatDiagnostic);
  const [rule] = translation.sheet.rules;
  const isRuleMissing = rule === undefined;
  if (isRuleMissing) {
    return {
      writes: [],
      errors
    };
  }

  const lowered = lowerDeclarations({
    extraGroups: viewTransitionGroups(),
    computed: computeDeclarations({
      matched: [rule],
      inline: []
    }),
    options: {
      elementType: "border",
      resolveVariable: resolveBuiltVariable,
      hasStyle: () => true,
      report(diagnostic) {
        errors.push(diagnostic.message);
      }
    }
  });
  return {
    writes: lowered.writes.map(({ target, value }) => [target, value]),
    errors
  };
}

test("a view-transition-name is written to the element, not set by a Style", () => {
  assert.deepEqual(lower("view-transition-name: photo-3"), {
    writes: [["view-transition-name", "photo-3"]],
    errors: []
  });
});

test("view-transition-name none names nothing", () => {
  assert.deepEqual(lower("view-transition-name: none").writes, []);
});

test("auto and match-element name each element apart, and auto takes the element's own name first", () => {
  const named: string[] = [];
  const [group] = viewTransitionGroups({
    name({ name }) {
      named.push(name);
      return () => undefined;
    }
  });
  const handler = group?.writes["view-transition-name"];
  const first = {};
  const second = {};
  for (const [control, value, name] of [[first, "match-element", ""], [first, "match-element", ""], [second, "auto", ""], [second, "auto", "photo"]] as const) {
    assert.deepEqual(lower(`view-transition-name: ${value}`).writes, [["view-transition-name", value]]);
    handler?.({
      control,
      value,
      native: Object.assign(Object.create(null), { read: () => name }),
      refreshText() {}
    });
  }

  const [one, again, other, own] = named;
  assert.equal(one, again, "an element keeps its name");
  assert.notEqual(one, other);
  assert.equal(own, "photo");
});

test("a value that is not one name is a build error", () => {
  const { writes, errors } = lower("view-transition-name: hero card");
  assert.deepEqual(writes, []);
  assert.match(errors.join("\n"), /expected a single value/u);
});

test("the write names the control through the host, and its undo takes the name away", () => {
  const named = new Map<object, string>();
  const [group] = viewTransitionGroups({
    name({ control, name }) {
      named.set(control, name);
      return () => named.delete(control);
    }
  });
  const control = {};
  const handler = group?.writes["view-transition-name"];
  const undo = handler?.({
    control,
    value: "hero",
    native: {} as unknown as WriteSeam,
    refreshText() {}
  });
  assert.equal(named.get(control), "hero");
  undo?.();
  assert.equal(named.has(control), false);
});
