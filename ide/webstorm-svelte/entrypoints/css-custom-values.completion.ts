import { cssCustomValues } from "intellij-svelte/css/previews";
import { defineCompletion } from "intellij-svelte/entrypoints";

import cssData from "../../../src/css/validate/vscode-css-data.json" with { type: "json" };
import { docLinks } from "#src/hover/doc-link.ts";
import { fontSvg } from "#src/inlays/spot-svg.ts";
import { themeForeground } from "#src/language/theme-foreground.ts";

const TEXT_STYLE = /TextBlockStyle$/u;
const SAMPLE_FAMILY = "Segoe UI Variable";

// The values of the library's own properties (`-winui-based-on`'s style keys, `-winui-shadow`'s modes) come from the
// same CSS data the IDE's documentation reads; a text style also shows what it looks like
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
      decorate: ({ value }) =>
        TEXT_STYLE.test(value)
          ? {
              image: {
                svg: fontSvg({
                  family: SAMPLE_FAMILY,
                  color
                })
              }
            }
          : undefined
    });
  }
});
