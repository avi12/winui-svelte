import { findProjectFiles } from "intellij-svelte/ide";
import type { Destination } from "winui-svelte-ide/convert/attribute-rewriter.ts";

import { convertFiles } from "#src/convert/convert-files.ts";
import type { DocumentHost } from "#src/convert/document-host.ts";

export const Notice = {
  TITLE: "winui-svelte",
  NO_SELECTION: "Select Svelte files or folders to convert their winui-svelte attributes"
} as const;

/** What the Convert Selection action does for the selected files and folders, and what it tells the user. */
export async function convertSelectedFiles({
  selectedPaths,
  destination,
  documents
}: {
  selectedPaths: readonly string[];
  destination: Destination;
  documents: DocumentHost;
}) {
  const files = await findProjectFiles({
    roots: selectedPaths,
    extensions: ["svelte"],
    limit: Infinity
  });
  const hasNoFiles = files.length === 0;
  if (hasNoFiles) {
    return Notice.NO_SELECTION;
  }

  return convertFiles({
    files,
    destination,
    documents
  });
}
