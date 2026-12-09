import { registerAttributePreviews } from "@/utils/previews/attribute-previews.ts";
import { defineExtension } from "vscode-svelte/entrypoint";

export default defineExtension({ activate: registerAttributePreviews });
