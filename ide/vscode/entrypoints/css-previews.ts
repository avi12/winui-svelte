import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { cssInlinePreviews } from "@/utils/previews/css-preview-hints.ts";
import { defineEditorPreviews } from "vscode-svelte/entrypoints";

// A gradient bar and an easing curve beside their values; each is a setting
export default defineEditorPreviews({
  languages: [SVELTE_LANGUAGE],
  hasHover: false,
  find: cssInlinePreviews
});
