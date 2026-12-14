import { scanAttributes } from "winui-svelte-ide/editing/markup-scan.ts";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";

import { enumRowDocs } from "#src/completion/row-docs.ts";
import { attributeKindOf, attributeValuesOf, componentNameOf } from "winui-svelte-ide/previews/value-kinds/attribute-kinds.ts";
import { valueSvg } from "winui-svelte-ide/previews/value-kinds/value-drawings.ts";

/**
 * The quick documentation of each word of an enum prop whose type draws nothing (what it means, the enum's and the
 * prop's Learn pages), added to the row the IDE already offers; the words that are drawn are the value pictures'.
 */
export async function valueCompletion({ text, path, offset, foreground }: { text: string; path: string; offset: number; foreground: string }) {
  if (!await isWinuiFile(path)) {
    return [];
  }

  const found = scanAttributes(text).find(attribute => attribute.valueStart <= offset && offset <= attribute.valueEnd);
  if (found === undefined) {
    return [];
  }

  const kind = attributeKindOf({
    tag: found.tag,
    attribute: found.attribute
  });
  const where = {
    component: componentNameOf(found.tag),
    prop: found.attribute
  };
  return attributeValuesOf({
    tag: found.tag,
    attribute: found.attribute
  }).flatMap(({ name: word, description }) => {
    const isDrawn = valueSvg({
      kind,
      value: word,
      color: foreground
    }) !== undefined;
    return isDrawn ? [] : [{
      label: word,
      documentation: enumRowDocs({
        name: word,
        description,
        where
      }),
      enrich: true,
      insertText: word,
      replaceStart: found.valueStart,
      replaceEnd: found.valueEnd
    }];
  });
}
