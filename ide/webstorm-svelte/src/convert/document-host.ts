import { readFile } from "node:fs/promises";

import { applyEdits, readDocument } from "intellij-svelte/ide";
import type { TextEdit } from "winui-svelte-ide/editing/text-edit.ts";

/** Where the converter reads and writes the files' text: the IDE in the plugin, a map in a test. */
export interface DocumentHost {
  read(file: string): Promise<string>;
  replace(options: { file: string; edit: TextEdit; commandName: string }): Promise<void>;
}

/** The IDE's own documents: unsaved changes are seen, and each write is one undo step. */
export const ideDocuments = {
  async read(file) {
    const document = await readDocument(file);
    return document?.text ?? readFile(file, "utf8");
  },
  async replace({ file, edit, commandName }) {
    await applyEdits({
      path: file,
      edits: [edit],
      commandName
    });
  }
} satisfies DocumentHost;
