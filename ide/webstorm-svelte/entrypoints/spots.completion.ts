import { defineCompletion } from "intellij-svelte/entrypoints";
import { queryLocalFonts } from "intellij-svelte/web-apis";

import { spotCompletion } from "#src/completion/spot-completion.ts";
import { themeForeground } from "#src/language/theme-foreground.ts";

async function listFamilies() {
  const fonts = await queryLocalFonts();
  return [...new Set(fonts.map(({ family }) => family))];
}

// The member rows each carry their glyph image, which takes longer to build than the default wait
const MEMBER_ROWS_TIMEOUT_MS = 1000;

export const completion = defineCompletion({
  filePatterns: ["*.svelte"],
  timeoutMs: MEMBER_ROWS_TIMEOUT_MS,
  triggerCharacters: ["\"", "'", ":", " ", ",", "."],
  async run({ text, path, offset }) {
    return spotCompletion({
      text,
      path,
      offset,
      foreground: await themeForeground(),
      listFamilies
    });
  }
});
