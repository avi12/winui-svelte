import { scanAttributes } from "winui-svelte-ide/editing/markup-scan.ts";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";

import { enumRowDocs } from "#src/completion/row-docs.ts";
import { attributeKindOf, attributeValuesOf, componentNameOf } from "winui-svelte-ide/previews/value-kinds/attribute-kinds.ts";
import { valueSvg } from "winui-svelte-ide/previews/value-kinds/value-drawings.ts";

/**
 * The quick documentation of each word of an enum prop (what it means, the enum's and the prop's Learn pages), and a
 * picture where the type looks like something, added to the row the IDE already offers.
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
  }).map(({ name: word, description }) => {
    const svg = valueSvg({
      kind,
      value: word,
      color: foreground
    });
    return {
      label: word,
      ...svg !== undefined && {
        image: {
          svg
        }
      },
      documentation: enumRowDocs({
        name: word,
        description,
        where
      }),
      enrich: true,
      insertText: word,
      replaceStart: found.valueStart,
      replaceEnd: found.valueEnd
    };
  });
}
