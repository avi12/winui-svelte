import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { readImage } from "intellij-svelte/ide";

import { escapeHtml } from "#src/language/markdown-html.ts";

import { valuePageAt } from "winui-svelte-ide/previews/value-kinds/value-page.ts";
import { valueDocsHtml } from "#src/hover/value-docs.ts";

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

  const page = valuePageAt({
    text,
    offset,
    foreground
  });
  if (page === undefined) {
    return null;
  }

  return {
    start: page.start,
    end: page.end,
    html: `<p><img src="${await pictureSrc(page.svg)}" alt="${escapeHtml(page.value)}"></p><p><b>${escapeHtml(page.value)}</b></p>${valueDocsHtml(page.doc)}`
  };
}

