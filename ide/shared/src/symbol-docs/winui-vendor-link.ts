import { cssPropertyLink, styleKeyLink } from "winui-svelte-ide/symbol-docs/learn-links.ts";
import { controlDocUrl } from "winui-svelte-ide/symbol-docs/web-types-docs.ts";
import { winuiValueOf } from "winui-svelte-ide/symbol-docs/winui-values.ts";

const BASED_ON = "-winui-based-on";

/**
 * The WinUI 3 page that documents a CSS symbol, for a doc-link resolver to list after the web's page: a `-winui-*`
 * property, a style key of `-winui-based-on`, or a value that has a WinUI name. Editor-independent: each IDE framework
 * feeds it into its own resolver (`vendors: link === undefined ? [] : [link]`).
 *
 * @example
 * winuiVendorLink({ name: "move", parent: "cursor" }); // { url, label: "WinUI: InputSystemCursorShape.SizeAll" }
 */
export function winuiVendorLink({ name, parent }: { name: string; parent?: string | undefined }) {
  const link = vendorLinkOf({
    name,
    parent
  });
  return link !== undefined && "url" in link && link.url !== undefined && link.label !== undefined
    ? {
        url: link.url,
        label: link.label
      }
    : undefined;
}

function vendorLinkOf({ name, parent }: { name: string; parent?: string | undefined }) {
  if (parent === undefined) {
    return cssPropertyLink(name);
  }

  if (parent === BASED_ON) {
    return styleKeyLink({
      key: name,
      controlUrl: controlDocUrl
    });
  }

  return winuiValueOf({
    property: parent,
    value: name
  });
}
