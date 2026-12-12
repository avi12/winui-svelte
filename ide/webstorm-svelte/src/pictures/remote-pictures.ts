import { tmpdir } from "node:os";
import path from "node:path";

import { refreshProviders } from "intellij-svelte/ide";
import { createRemotePictures } from "winui-svelte-ide/pictures/picture-remote.ts";
import { pictureTables } from "winui-svelte-ide/picture-sources/picture-spec.ts";

let shared: ReturnType<typeof createRemotePictures> | undefined;

/** The one fetcher of remote pictures: bounded, cached on disk, and started the first time a file names one. */
export function remotePictures() {
  shared ??= createRemotePictures({
    cacheFolder: path.join(tmpdir(), pictureTables.remote.cacheFolder),
    onSettled: refreshProviders
  });
  return shared;
}
