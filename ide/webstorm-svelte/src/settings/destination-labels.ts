import { Destination } from "winui-svelte-ide/convert/attribute-rewriter.ts";
import { Theme } from "winui-svelte-ide/css/css-media.ts";

/** The destinations in the order the combo box lists them, with the words it shows. */
export const DESTINATION_CHOICES = [
  {
    value: Destination.STYLE_BLOCK,
    label: "A rule in the <style> block"
  },
  {
    value: Destination.STYLE_DIRECTIVE,
    label: "A style: directive on the element"
  }
] as const;

/** The themes the media query answer can assume, in the order the combo box lists them. */
export const THEME_CHOICES = [Theme.DARK, Theme.LIGHT] as const;
