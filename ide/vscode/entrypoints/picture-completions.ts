import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { pictureCompletionProvider, TRIGGER_CHARACTERS } from "@/utils/previews/picture-completions.ts";
import { pictureSession } from "@/utils/previews/picture-session.ts";
import { defineCompletionItemProvider } from "vscode-svelte/entrypoints";

export default defineCompletionItemProvider({
  selector: SVELTE_LANGUAGE,
  createProvider: context => pictureCompletionProvider(pictureSession(context)),
  extra: TRIGGER_CHARACTERS
});
