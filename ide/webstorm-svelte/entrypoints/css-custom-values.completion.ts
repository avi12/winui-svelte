import { cssCustomValues } from "intellij-svelte/css/previews";
import { defineCompletion } from "intellij-svelte/entrypoints";

import cssData from "../../../src/css/validate/vscode-css-data.json" with { type: "json" };
import { shadowModeSvg } from "winui-svelte-ide/previews/shadow-mode-svg.ts";
import { styleKeySvg } from "winui-svelte-ide/symbol-docs/style-keys.ts";

import { docLinks } from "#src/hover/doc-link.ts";
import { themeForeground } from "#src/language/theme-foreground.ts";

const STYLE_ICON_SIZE = 16;

// The values of the library's own properties (`-winui-based-on`'s style keys, `-winui-shadow`'s modes) come from the
// same CSS data the IDE's documentation reads; a style key shows what it looks like
export const completion = defineCompletion({
  filePatterns: ["*.svelte", "*.css", "*.pcss"],
  triggerCharacters: [":", " "],
  async run({ text, path, offset }) {
    const color = await themeForeground();
    return cssCustomValues({
      text,
      path,
      offset,
      data: cssData,
      links: subject => docLinks({ subject }),
      decorate({ property, value }) {
        const svg = property === "-winui-shadow" ? shadowModeSvg({
          mode: value,
          size: STYLE_ICON_SIZE
        }) : styleKeySvg({
          name: value,
          foreground: color,
          size: STYLE_ICON_SIZE
        });
        return svg === undefined ? undefined : {
          image: {
             svg 
          }
        };
      }
    });
  }
});
