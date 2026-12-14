import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { useEditorTypeScript } from "@/utils/editor-typescript.ts";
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
  setup: useEditorTypeScript,
  find: attributePreviews
});
