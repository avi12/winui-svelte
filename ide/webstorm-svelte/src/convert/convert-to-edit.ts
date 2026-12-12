import { convertText } from "winui-svelte-ide/convert/attribute-rewriter.ts";
import type { Destination } from "winui-svelte-ide/convert/attribute-rewriter.ts";
import { minimalEdit } from "winui-svelte-ide/editing/minimal-edit.ts";

/**
 * Everything convertible in a file, converted: the one edit that makes the file the converted text (what the two
 * share at the start and the end stays, so the caret and the folds outside the change stay), and how many
 * attributes moved. `edit` is undefined when nothing converts.
 */
export function convertToEdit({ text, destination }: { text: string; destination: Destination }) {
  const converted = convertText({
    fileText: text,
    destination
  });
  const hasNothing = converted.count === 0;
  return {
    count: converted.count,
    edit: hasNothing
      ? undefined
      : minimalEdit({
          before: text,
          after: converted.text
        })
  };
}
