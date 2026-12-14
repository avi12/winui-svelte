import { useEditorTypeScript } from "@/utils/editor-typescript.ts";
import { documentCache } from "@/utils/document-cache.ts";
import { isEnabled, isRemoteEnabled, lineOf } from "@/utils/previews/picture-previews.ts";
import { projectRootOf } from "winui-svelte-ide/editing/winui-project.ts";
import { pictureTables } from "winui-svelte-ide/picture-sources/picture-spec.ts";
import { Variant } from "winui-svelte-ide/picture-sources/picture-spots.ts";
import { loadPicture } from "winui-svelte-ide/pictures/picture-load.ts";
import { createRemotePictures } from "winui-svelte-ide/pictures/picture-remote.ts";
import { resolvedPictures } from "winui-svelte-ide/pictures/picture-resolve.ts";
import { EventEmitter } from "vscode";
import type { ExtensionContext, TextDocument } from "vscode";
import path from "node:path";

const sessions = new WeakMap<ExtensionContext, ReturnType<typeof createSession>>();

function createSession(context: ExtensionContext) {
  useEditorTypeScript();
  const settled = new EventEmitter<void>();
  context.subscriptions.push(settled);
  const remote = createRemotePictures({
    cacheFolder: path.join(context.globalStorageUri.fsPath, pictureTables.remote.cacheFolder),
    onSettled() {
      pictures.clear();
      settled.fire();
    }
  });
  const pictures = documentCache({
    compute: async document => isEnabled() ? resolvedPictures({
      text: document.getText(),
      file: document.uri.fsPath,
      isRemoteEnabled: isRemoteEnabled(),
      remote,
      isMarkup: true
    }) : [],
    stamp: () => JSON.stringify([isEnabled(), isRemoteEnabled()])
  });

  async function describe({ document, value }: {
    document: TextDocument;
    value: string;
  }) {
    const picture = await loadPicture({
      value,
      file: document.uri.fsPath,
      root: await projectRootOf(document.uri.fsPath),
      isRemoteEnabled: false,
      remote
    });
    return lineOf({
      resolved: {
        picture,
        spot: {
          value,
          start: 0,
          end: 0,
          variant: Variant.ANY,
          group: 0
        }
      },
      theme: ""
    });
  }

  return {
    pictures: pictures.get,
    describe,
    /** Fires when a remote picture finished loading, so what was drawn for it is out of date. */
    onSettled: settled.event
  };
}

/**
 * The pictures of the documents and the remote picture loader of one run of the extension, shared by the previews, the
 * hover, the completions and the warnings that read them.
 */
export function pictureSession(context: ExtensionContext) {
  const existing = sessions.get(context);
  if (existing !== undefined) {
    return existing;
  }

  const session = createSession(context);
  sessions.set(context, session);
  return session;
}
