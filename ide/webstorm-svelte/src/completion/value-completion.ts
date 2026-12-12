import { scanAttributes } from "winui-svelte-ide/editing/markup-scan.ts";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";

import { attributeKindOf, attributeWordsOf } from "#src/previews/attribute-kinds.ts";
import { valueSvg } from "#src/previews/value-drawings.ts";

/** A picture on each word of an enum prop whose type looks like something, added to the row the IDE already offers. */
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
  return attributeWordsOf({
    tag: found.tag,
    attribute: found.attribute
  }).flatMap(word => {
    const svg = valueSvg({
      kind,
      value: word,
      color: foreground
    });
    return svg === undefined ? [] : [{
      label: word,
      image: {
         svg 
      },
      enrich: true,
      insertText: word,
      replaceStart: found.valueStart,
      replaceEnd: found.valueEnd
    }];
  });
}
