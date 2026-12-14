import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { useEditorTypeScript } from "@/utils/editor-typescript.ts";
import { attributePreviews } from "@/utils/previews/attribute-previews.ts";
import { defineEditorPreviews } from "vscode-svelte/entrypoints";

// The icon and color beside their values
export default defineEditorPreviews({
  languages: [SVELTE_LANGUAGE],
  types: {
    glyph: {},
    color: {}
  },
  hasHover: false,
  setup: useEditorTypeScript,
  find: attributePreviews
});
