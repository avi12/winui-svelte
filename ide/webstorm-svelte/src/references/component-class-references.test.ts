import assert from "node:assert/strict";
import { after, test } from "node:test";

import { componentClassReferences } from "#src/references/component-class-references.ts";
import { createProjects, writeProjectFile } from "#src/testing/projects.ts";

const projects = await createProjects();
after(() => projects.remove());
const DEPENDENT = await writeProjectFile({
  project: projects.dependent,
  name: "A.svelte",
  content: ""
});
const STYLE = "\n<style>\n  .note {\n    color: red;\n  }\n</style>\n";

function referencesIn({ markup, path = DEPENDENT }: { markup: string; path?: string }) {
  return componentClassReferences({
    text: markup + STYLE,
    path
  });
}

test("a class string in a component array resolves to its rule", async () => {
  const markup = '<TextBlock class={["note", { "b": y }]} />';
  const [found, ...others] = await referencesIn({ markup });
  const text = markup + STYLE;
  assert.equal(others.length, 0);
  assert.equal(text.slice(found?.start, found?.end), "note");
  assert.equal(text.slice(found?.target.start, found?.target.end), ".note");
  assert.equal(found?.canRename, true);
  assert.equal((found?.target.start ?? 0) > (found?.start ?? 0), true);
  assert.equal(found?.target.path, DEPENDENT);
});

test("an object key in a component array resolves to its rule", async () => {
  const markup = '<TextBlock class={["a", { "note": y }]} />';
  const [found] = await referencesIn({ markup });
  assert.equal((markup + STYLE).slice(found?.start, found?.end), "note");
});

test("every class of a string with several is linked on its own", async () => {
  const markup = '<TextBlock class={["note other"]} />';
  const text = `${markup}${STYLE}<style>.other {}</style>`;
  const found = await componentClassReferences({
    text,
    path: DEPENDENT
  });
  assert.deepEqual(
    found.map(reference => text.slice(reference.start, reference.end)),
    ["note", "other"]
  );
});

test("a class directive on a component resolves to its rule", async () => {
  const markup = "<TextBlock class:note={x} />";
  const [found] = await referencesIn({ markup });
  assert.equal((markup + STYLE).slice(found?.start, found?.end), "note");
});

test("a class directive keeps a dashed name whole", async () => {
  const text =
    "<TextBlock class:note--collapsed={x} />\n<style>\n  .note--collapsed {\n    display: none;\n  }\n</style>\n";
  const [found] = await componentClassReferences({
    text,
    path: DEPENDENT
  });
  assert.equal(text.slice(found?.start, found?.end), "note--collapsed");
  assert.equal(text.slice(found?.target.start, found?.target.end), ".note--collapsed");
});

test("a name with no rule is not linked", async () => {
  assert.deepEqual(await referencesIn({ markup: '<TextBlock class={["nothing"]} />' }), []);
});

test("the value of an object property and a conditional are not class names", async () => {
  assert.deepEqual(
    await referencesIn({ markup: '<TextBlock class={[cond ? "note" : "other", { a: "note" }]} />' }),
    []
  );
});

test("there is no reference on an html element array", async () => {
  assert.deepEqual(await referencesIn({ markup: '<div class={["note"]}></div>' }), []);
});

test("the rule is the first one of that name in the file", async () => {
  const text =
    '<TextBlock class={["note"]} />\n<style>\n  .note { color: red; }\n  .note:hover { color: blue; }\n</style>\n';
  const [found] = await componentClassReferences({
    text,
    path: DEPENDENT
  });
  assert.equal(found?.target.start, text.indexOf(".note"));
});
