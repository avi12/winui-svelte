import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { attributePreviews } from "@/utils/previews/attribute-previews.ts";
import { defineEditorPreviews } from "vscode-svelte/entrypoint";

// The icon and color beside their values
export default defineEditorPreviews({
  selector: SVELTE_LANGUAGE,
  types: {
    glyph: {},
    color: {}
  },
  hasHover: false,
  find: attributePreviews
});
