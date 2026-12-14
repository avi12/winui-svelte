import { registerSvelteCompletionDedupe } from "@/utils/previews/svelte-completions.ts";
import { defineExtension } from "vscode-svelte/entrypoint";

// A hook into the Svelte extension's own completions, which no entrypoint kind covers
export default defineExtension({
  activate: context => registerSvelteCompletionDedupe(context).catch(error => {
    console.error("The Svelte completions could not be deduplicated", error);
  })
});
