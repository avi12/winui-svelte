import { resolveDocLinks } from "intellij-svelte/doc-links";
import type { DocSubject } from "intellij-svelte/doc-links";
import { winuiVendorLink } from "winui-svelte-ide/symbol-docs/winui-vendor-link.ts";

/**
 * The links of a CSS symbol in one row: the web page (the exact MDN anchor, else the enclosing MDN page) and, when the
 * symbol has a WinUI 3 page (a `-winui-*` property, a style key of `-winui-based-on`, a value with a WinUI name), the
 * page that documents it, each labelled with what it opens.
 *
 * @example
 * docLinks({ subject: { domain: "css", name: "move", parent: "cursor" } }); // MDN: cursor, WinUI: InputSystemCursorShape.SizeAll
 */
export function docLinks({ subject }: { subject: DocSubject }) {
  const link = winuiVendorLink(subject);
  return resolveDocLinks({
    subject,
    vendors: link === undefined ? [] : [link]
  });
}
