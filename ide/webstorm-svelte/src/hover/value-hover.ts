import { scanAttributes } from "winui-svelte-ide/editing/markup-scan.ts";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { readImage } from "intellij-svelte/ide";

import { escapeHtml } from "#src/language/markdown-html.ts";
import { valueKindDoc } from "winui-svelte-ide/previews/value-kinds/value-kind-docs.ts";

import { attributeKindOf, elementDocOf } from "#src/previews/attribute-kinds.ts";
import { valueSvg } from "#src/previews/value-drawings.ts";

const PREVIEW_HEIGHT = 48;

// The popup shows only an <img>: the picture goes in as a PNG the IDE draws, or as the SVG when it cannot
async function pictureSrc(svg: string) {
  try {
    const picture = await readImage({
      source: {
         svg 
      },
      height: PREVIEW_HEIGHT
    });
    if (picture !== null && "png" in picture.image) {
      return `data:image/png;base64,${picture.image.png}`;
    }
  } catch {
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  }

  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** The larger picture of the value under the pointer of a prop whose type looks like something, with the value beside it. */
export async function valueHover({ text, path, offset, foreground }: { text: string; path: string; offset: number; foreground: string }) {
  if (!await isWinuiFile(path)) {
    return null;
  }

  const found = scanAttributes(text).find(attribute => attribute.valueStart <= offset && offset <= attribute.valueEnd);
  if (found === undefined) {
    return null;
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
    return null;
  }

  return {
    start: found.valueStart,
    end: found.valueEnd,
    html: `<p><img src="${await pictureSrc(svg)}" alt="${escapeHtml(found.value)}"></p><p><b>${escapeHtml(found.value)}</b></p>${docsHtml([valueKindDoc(kind), elementDocOf(found.tag)])}`
  };
}

// The Learn pages of the type and of the element, as one line of anchors under the picture
function docsHtml(docs: readonly ({
   label: string;
   url: string 
} | undefined)[]) {
  const anchors = docs.flatMap(doc => doc === undefined ? [] : [`<a href="${escapeHtml(doc.url)}">${escapeHtml(doc.label)}</a>`]);
  return anchors.length === 0 ? "" : `<p>Docs: ${anchors.join(" · ")}</p>`;
}
