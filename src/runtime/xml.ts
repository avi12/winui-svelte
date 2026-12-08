const XML_ESCAPES = new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ["\"", "&quot;"],
  ["'", "&apos;"]
]);
const XML_SPECIAL = /[&<>"']/gu;

/**
 * Escapes text for XML.
 *
 * @param text - The text.
 * @returns The text, safe between tags and inside a quoted attribute.
 */
export function escapeXml(text: string) {
  return text.replace(XML_SPECIAL, character => XML_ESCAPES.get(character) ?? character);
}
