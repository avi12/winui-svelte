import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";

import { Destination } from "winui-svelte-ide/convert/attribute-rewriter.ts";
import { applyEdits } from "winui-svelte-ide/editing/text-edit.ts";
import type { TextEdit } from "winui-svelte-ide/editing/text-edit.ts";

import { convertSelectedFiles, Notice } from "#src/convert/convert-actions.ts";
import { COMMAND_NAME, convertFiles } from "#src/convert/convert-files.ts";
import type { DocumentHost } from "#src/convert/document-host.ts";
import { createProjects, writeProjectFile } from "#src/testing/projects.ts";

const projects = await createProjects();
after(() => projects.remove());
const TWO_ELEMENTS = '<TextBlock visibility="Collapsed" />\n<TextBlock visibility="Visible" opacity="0.5" />\n';

function memoryDocuments() {
  const written = new Map<string, string>();
  const commands: string[] = [];
  const documents = {
    async read(file) {
      return written.get(file) ?? readFile(file, "utf8");
    },
    async replace({ file, edit, commandName }: { file: string; edit: TextEdit; commandName: string }) {
      const before = written.get(file) ?? (await readFile(file, "utf8"));
      written.set(
        file,
        applyEdits({
          text: before,
          edits: [edit]
        })
      );
      commands.push(commandName);
    }
  } satisfies DocumentHost;
  return {
    documents,
    written,
    commands
  };
}

test("the open file is converted in one undoable command and the user is told how many attributes moved", async () => {
  const file = await writeProjectFile({
    project: projects.dependent,
    name: "one/A.svelte",
    content: TWO_ELEMENTS
  });
  const { documents, written, commands } = memoryDocuments();
  const body = await convertFiles({
    files: [file],
    destination: Destination.STYLE_BLOCK,
    documents
  });
  assert.match(body, /^\d+ attributes converted in 1 files$/);
  assert.deepEqual(commands, [COMMAND_NAME]);
  assert.equal(written.get(file)?.includes("visibility="), false);
});

test("several elements without a class get distinct names", async () => {
  const file = await writeProjectFile({
    project: projects.dependent,
    name: "two/A.svelte",
    content: TWO_ELEMENTS
  });
  const { documents, written } = memoryDocuments();
  await convertFiles({
    files: [file],
    destination: Destination.STYLE_BLOCK,
    documents
  });
  const classes = [...(written.get(file) ?? "").matchAll(/class="([^"]+)"/gu)].map(found => found[1]);
  assert.equal(new Set(classes).size, 2);
});

test("a second run changes nothing", async () => {
  const file = await writeProjectFile({
    project: projects.dependent,
    name: "three/A.svelte",
    content: TWO_ELEMENTS
  });
  const { documents, commands } = memoryDocuments();
  await convertFiles({
    files: [file],
    destination: Destination.STYLE_BLOCK,
    documents
  });
  const second = await convertFiles({
    files: [file],
    destination: Destination.STYLE_BLOCK,
    documents
  });
  assert.equal(second, "0 attributes converted in 0 files, skipped 1 (nothing to convert)");
  assert.equal(commands.length, 1);
});

test("the directive destination writes a style: directive", async () => {
  const file = await writeProjectFile({
    project: projects.dependent,
    name: "four/A.svelte",
    content: '<TextBlock visibility="Collapsed" />'
  });
  const { documents, written } = memoryDocuments();
  await convertFiles({
    files: [file],
    destination: Destination.STYLE_DIRECTIVE,
    documents
  });
  assert.equal(written.get(file), '<TextBlock style:display="none" />');
});

test("a selection expands folders, skips excluded ones and ignores other files", async () => {
  const kept = await writeProjectFile({
    project: projects.dependent,
    name: "sel/src/A.svelte",
    content: TWO_ELEMENTS
  });
  await writeProjectFile({
    project: projects.dependent,
    name: "sel/node_modules/dep/B.svelte",
    content: TWO_ELEMENTS
  });
  await writeProjectFile({
    project: projects.dependent,
    name: "sel/src/notes.txt",
    content: "x"
  });
  const { documents, written } = memoryDocuments();
  const body = await convertSelectedFiles({
    selectedPaths: [`${projects.dependent}/sel`],
    destination: Destination.STYLE_BLOCK,
    documents
  });
  assert.match(body, /in 1 files$/);
  assert.deepEqual([...written.keys()], [kept]);
});

test("a selection with no Svelte file says so", async () => {
  const note = await writeProjectFile({
    project: projects.dependent,
    name: "plain/notes.txt",
    content: "x"
  });
  const { documents } = memoryDocuments();
  assert.equal(
    await convertSelectedFiles({
      selectedPaths: [note],
      destination: Destination.STYLE_BLOCK,
      documents
    }),
    Notice.NO_SELECTION
  );
});

test("a selection of several files and folders converts each file once, in path order", async () => {
  const first = await writeProjectFile({
    project: projects.dependent,
    name: "multi/a/A.svelte",
    content: TWO_ELEMENTS
  });
  const second = await writeProjectFile({
    project: projects.dependent,
    name: "multi/b/B.svelte",
    content: TWO_ELEMENTS
  });
  const { documents, written } = memoryDocuments();
  await convertSelectedFiles({
    selectedPaths: [`${projects.dependent}/multi`, second],
    destination: Destination.STYLE_BLOCK,
    documents
  });
  assert.deepEqual([...written.keys()], [first, second]);
});
