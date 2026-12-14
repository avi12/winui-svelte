import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { pictureHover } from "@/utils/previews/picture-previews.ts";
import { pictureSession } from "@/utils/previews/picture-session.ts";
import { defineHoverProvider } from "vscode-svelte/entrypoints";

// A larger picture with its name, size and, for an .ico, its frames; the light and dark taskbar pictures side by side
// on their backgrounds
export default defineHoverProvider({
  selector: SVELTE_LANGUAGE,
  createProvider: context => ({
    provideHover: async (document, position) => pictureHover({
      document,
      position,
      resolved: await pictureSession(context).pictures(document)
    })
  })
});
