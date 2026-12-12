import type { Destination } from "winui-svelte-ide/convert/attribute-rewriter.ts";
import { reportSummary, SkipReason } from "winui-svelte-ide/editing/report.ts";

import { convertToEdit } from "#src/convert/convert-to-edit.ts";
import type { DocumentHost } from "#src/convert/document-host.ts";

export const COMMAND_NAME = "Convert winui-svelte attributes to CSS";

async function convertOne({
  file,
  destination,
  documents
}: {
  file: string;
  destination: Destination;
  documents: DocumentHost;
}) {
  const { edit, count } = convertToEdit({
    text: await documents.read(file),
    destination
  });
  if (edit === undefined) {
    return {
      count: 0,
      skipReason: SkipReason.NOTHING_TO_CONVERT
    };
  }

  await documents.replace({
    file,
    edit,
    commandName: COMMAND_NAME
  });
  return {
    count,
    skipReason: undefined
  };
}

/**
 * Converts every convertible attribute of the files, one file after another (each its own undo step), and says what
 * happened in one sentence: how many attributes moved in how many files, and the files skipped by reason.
 */
export async function convertFiles({
  files,
  destination,
  documents
}: {
  files: readonly string[];
  destination: Destination;
  documents: DocumentHost;
}) {
  const skipped = new Map<SkipReason, number>();
  let attributes = 0;
  let changedFiles = 0;
  for (const file of files) {
    const outcome = await convertOne({
      file,
      destination,
      documents
    });
    attributes += outcome.count;
    changedFiles += outcome.count > 0 ? 1 : 0;

    if (outcome.skipReason !== undefined) {
      skipped.set(outcome.skipReason, (skipped.get(outcome.skipReason) ?? 0) + 1);
    }
  }

  return reportSummary({
    attributes,
    changedFiles,
    skipped
  });
}
