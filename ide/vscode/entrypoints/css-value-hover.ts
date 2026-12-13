import { registerCursorCompletions } from "@/utils/previews/cursor-completions.ts";
import { registerCssValueHover } from "@/utils/previews/css-value-hover.ts";
import { defineExtension } from "vscode-svelte/entrypoint";

export default defineExtension({
  activate(context) {
    registerCssValueHover(context);
    registerCursorCompletions(context);
  }
});
