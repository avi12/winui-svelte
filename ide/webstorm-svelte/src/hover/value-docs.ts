import { scanAttributes } from "winui-svelte-ide/editing/markup-scan.ts";
import { propLinks } from "winui-svelte-ide/symbol-docs/web-types-docs.ts";

import { escapeHtml } from "#src/language/markdown-html.ts";
import { componentNameOf, elementDocOf } from "#src/previews/attribute-kinds.ts";

interface DocLink {
  label: string;
  url: string;
}

// The Learn page of the prop whose value holds the offset, else of its element
function propDocAt({ text, offset }: { text: string; offset: number }) {
  const found = scanAttributes(text).find(attribute => attribute.valueStart <= offset && offset <= attribute.valueEnd);
  if (found === undefined) {
    return undefined;
  }

  const { prop } = propLinks({
    tag: componentNameOf(found.tag),
    name: found.attribute
  });
  return prop.url === undefined ? elementDocOf(found.tag) : prop;
}

/**
 * The line of Learn links under the popup of a value: the page of what the value is (the enum, the icon font, Color,
 * FontFamily) and the page of the prop it is given to.
 */
export function valueDocsHtml({ text, offset, kindDoc }: { text: string; offset: number; kindDoc: DocLink | undefined }) {
  const docs = [kindDoc, propDocAt({
    text,
    offset
  })].filter(doc => doc !== undefined);
  const anchors = docs.map(doc => `<a href="${escapeHtml(doc.url)}">${escapeHtml(doc.label)}</a>`);
  return anchors.length === 0 ? "" : `<p>Docs: ${anchors.join(" · ")}</p>`;
}
