import { dedupeCompletions, resolveMember } from "@/utils/previews/svelte-completions.ts";
import { defineSvelteCompletions } from "vscode-svelte/entrypoints";

// A hook into the Svelte extension's own completions, which no other entrypoint kind covers
export default defineSvelteCompletions({
  provide: dedupeCompletions,
  resolve: resolveMember
});
