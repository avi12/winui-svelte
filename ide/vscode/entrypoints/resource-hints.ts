import { registerResourceHints } from "@/utils/previews/resource-hints.ts";
import { defineExtension } from "vscode-svelte/entrypoint";

export default defineExtension({ activate: registerResourceHints });
