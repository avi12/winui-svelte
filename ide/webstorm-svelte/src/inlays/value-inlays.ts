import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { scanAttributes } from "winui-svelte-ide/editing/markup-scan.ts";

import { attributeKindOf } from "winui-svelte-ide/previews/value-kinds/attribute-kinds.ts";
import { valueSvg } from "winui-svelte-ide/previews/value-kinds/value-drawings.ts";

/**
 * A picture before the value of every prop of the library whose type looks like something (a thickness, a corner
 * radius, an alignment, an orientation), found by the type the library gives the prop, never by its name.
 */
export async function valueInlays({ text, path, foreground }: { text: string; path: string; foreground: string }) {
  if (!await isWinuiFile(path)) {
    return [];
  }

  return scanAttributes(text).flatMap(found => {
    const svg = valueSvg({
      kind: attributeKindOf({
        tag: found.tag,
        attribute: found.attribute
      }),
      value: found.value,
      color: foreground
    });
    return svg === undefined ? [] : [{
      offset: found.valueStart,
      image: {
         svg 
      },
      tooltip: found.value
    }];
  });
}
