import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { resourceSwatches } from "@/utils/previews/resource-hints.ts";
import { defineEditorPreviews } from "vscode-svelte/entrypoint";

// The swatch drawn before each `var(--name)` of a WinUI color resource, in the editor
export default defineEditorPreviews({
  selector: SVELTE_LANGUAGE,
  hasHover: false,
  find: resourceSwatches
});
