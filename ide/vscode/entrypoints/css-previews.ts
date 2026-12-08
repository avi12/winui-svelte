import { registerCssPreviews } from "@/utils/previews/css-preview-hints.ts";
import { defineExtension } from "vscode-svelte/entrypoint";

export default defineExtension({ activate: registerCssPreviews });
