import { imageSizeAttributes } from "intellij-svelte/language";

const BLOCK_SEPARATOR = "\n\n";
const RULE = "---";
const IMAGE = /!\[(?<alt>[^\]]*)\]\((?<uri>data:[^)\s]+)\)/gu;
const LINK = /\[(?<text>[^\]]+)\]\((?<uri>https:\/\/[^)\s]+)\)/gu;
const BOLD = /\*\*(?<text>[^*]+)\*\*/gu;
const CODE = /`(?<text>[^`]+)`/gu;
const ESCAPES = new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ['"', "&quot;"]
]);

export function escapeHtml(text: string) {
  return text.replaceAll(/[&<>"]/gu, character => ESCAPES.get(character) ?? character);
}

function inlineHtml(text: string) {
  return escapeHtml(text)
    .replaceAll(IMAGE, (_whole, alt: string, uri: string) => `<img src="${uri}"${imageSizeAttributes(uri)} alt="${alt}">`)
    .replaceAll(LINK, '<a href="$<uri>">$<text></a>')
    .replaceAll(BOLD, "<b>$<text></b>")
    .replaceAll(CODE, "<code>$<text></code>")
    .replaceAll("\n", "<br>");
}

/**
 * The HTML of the small markdown the shared previews write: paragraphs, bold, code, rules and data-URI images and https links.
 * Everything else is text, escaped.
 */
export function markdownToHtml(markdown: string) {
  return markdown
    .split(BLOCK_SEPARATOR)
    .map(block => (block === RULE ? "<hr>" : `<p>${inlineHtml(block)}</p>`))
    .join("");
}
