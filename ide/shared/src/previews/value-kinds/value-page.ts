import { scanAttributes } from "winui-svelte-ide/editing/markup-scan.ts";
import { imageOf } from "winui-svelte-ide/previews/preview.ts";
import { attributeKindOf } from "winui-svelte-ide/previews/value-kinds/attribute-kinds.ts";
import { valueSvg } from "winui-svelte-ide/previews/value-kinds/value-drawings.ts";
import { valueKindDoc } from "winui-svelte-ide/previews/value-kinds/value-kind-docs.ts";
import { isOffsetIn } from "winui-svelte-ide/editing/offset-range.ts";

/**
 * The page of the value under the offset of a prop whose type looks like something (an alignment, a stretch, a pen cap or
 * join, a weight, a style, a thickness, a radius...): the range of the value, its picture and the same page as markdown, with the link to what
 * the value is. Undefined where the offset is not in such a value.
 */
export function valuePageAt({ text, offset, foreground }: {
  text: string;
  offset: number;
  foreground: string;
}) {
  const found = scanAttributes(text).find(attribute => isOffsetIn({
    start: attribute.valueStart,
    end: attribute.valueEnd,
    offset
  }));
  if (found === undefined) {
    return undefined;
  }

  const kind = attributeKindOf({
    tag: found.tag,
    attribute: found.attribute
  });
  const svg = valueSvg({
    kind,
    value: found.value,
    color: foreground
  });
  if (svg === undefined) {
    return undefined;
  }

  const doc = valueKindDoc(kind);
  const link = doc === undefined ? "" : `\n\nDocs: [${doc.label}](${doc.url})`;
  return {
    start: found.valueStart,
    end: found.valueEnd,
    svg,
    value: found.value,
    doc,
    markdown: `${imageOf({
      svg,
      alt: found.value
    })}\n\n**${found.value}**${link}`
  };
}
