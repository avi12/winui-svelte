import { useEditorTypeScript } from "@/utils/editor-typescript.ts";
import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { pictureDecorations } from "@/utils/previews/picture-previews.ts";
import { pictureSession } from "@/utils/previews/picture-session.ts";
import { defineEditorPreviews } from "vscode-svelte/entrypoints";

// The picture beside the path of every prop, option and object key the library types as a picture. Remote pictures
// are fetched only with winuiSvelte.previews.remotePictures on, with a timeout, a size cap and an on-disk cache
export default defineEditorPreviews({
  languages: [SVELTE_LANGUAGE],
  hasHover: false,
  setup: useEditorTypeScript,
  async find(document, { context }) {
    const session = pictureSession(context);
    return pictureDecorations({
      document,
      resolved: await session.pictures(document)
    });
  },
  onPreviews({ refresh }, context) {
    context.subscriptions.push(pictureSession(context).onSettled(() => refresh()));
  }
});
