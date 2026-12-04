import { registerPictureViews } from "@/utils/picture-previews.ts";
import { defineExtension } from "vscode-svelte/entrypoint";

export default defineExtension({ activate: registerPictureViews });
