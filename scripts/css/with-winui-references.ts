import { resolveDocLinks, withDocReferences } from "intellij-svelte/doc-links";
import { winuiVendorLink } from "#ide/shared/src/symbol-docs/winui-vendor-link.ts";

/**
 * CSS custom data with `references` on each property and value: the web's MDN page, then the WinUI page the shared
 * vendor supplier names. A build tool, so it uses the framework's generic algorithm directly, not an IDE package.
 *
 * @example
 * withWinuiReferences({ properties: [{ name: "-winui-based-on" }] });
 */
export function withWinuiReferences<Data extends Parameters<typeof withDocReferences>[0]["data"]>(data: Data) {
  return withDocReferences({
    data,
    links(subject) {
      const link = winuiVendorLink(subject);
      return resolveDocLinks({
        subject,
        vendors: link === undefined ? [] : [link]
      });
    }
  });
}
