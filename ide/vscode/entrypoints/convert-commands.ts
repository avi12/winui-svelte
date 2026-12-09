import { registerConvertCommands } from "@/utils/convert/convert-commands.ts";
import { defineExtension } from "vscode-svelte/entrypoint";

export default defineExtension({ activate: registerConvertCommands });
