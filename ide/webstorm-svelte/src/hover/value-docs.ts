import { escapeHtml } from "#src/language/markdown-html.ts";

/**
 * The link under the popup of a value to the page of what the value is (the enum, the icon font, Color, FontFamily).
 * The prop's own page is the prop section's, which the same popup shows, so each link appears once.
 */
export function valueDocsHtml(kindDoc: {
  label: string;
  url: string;
} | undefined) {
  return kindDoc === undefined ? "" : `<p>Docs: <a href="${escapeHtml(kindDoc.url)}">${escapeHtml(kindDoc.label)}</a></p>`;
}
