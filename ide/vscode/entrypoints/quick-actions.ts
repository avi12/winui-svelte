import { registerQuickActions } from "@/utils/quick-actions.ts";
import { defineExtension } from "vscode-svelte/entrypoint";

export default defineExtension({ activate: registerQuickActions });
