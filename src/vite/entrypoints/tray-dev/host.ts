import { UPDATE_REQUEST } from "./protocol.ts";
import type { TrayReply } from "./protocol.ts";
import { isBun } from "#src/runtime/runtime-engine.js";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

/**
 * The tray process's side of the dev server: it keeps running, and on request
 * loads the entrypoint's bundle again and makes its icons anew from it. Bundled
 * into the dev build of `tray.js` only.
 */
const TAKEN = "another tray holds this guid; quit it, then save again";
const NO_TRAY = "the entrypoint exports no tray";

/** What `serveLiveTray` makes the trays with. */
export interface LiveTrayOptions<TTray extends { readonly guid: string }> {
  /** The entrypoint's default export, as it is on disk now. */
  readonly load: () => Promise<TTray | readonly TTray[]>;
  /** Claims the right to be the one tray of a guid. */
  readonly claim: (options: { guid: string }) => boolean;
  /** Shows one tray. */
  readonly create: (tray: TTray) => { remove(): void };
}

// The trays on screen, replaced as a whole. Whatever fails, the previous ones
// stay or come back.
function liveTrays<TTray extends { readonly guid: string }>({ load, claim, create }: LiveTrayOptions<TTray>) {
  const claimed = new Set<string>();
  let trays: readonly TTray[] = [];
  let handles: readonly { remove(): void }[] = [];

  function removeAll(shown: readonly { remove(): void }[]) {
    for (const handle of shown) {
      handle.remove();
    }
  }

  function show(wanted: readonly TTray[]) {
    const shown: { remove(): void }[] = [];
    try {
      for (const tray of wanted) {
        shown.push(create(tray));
      }
    } catch (error) {
      removeAll(shown);
      throw error;
    }

    return shown;
  }

  async function entrypoint() {
    const loaded = await load();
    const wanted: TTray[] = [];
    return wanted.concat(loaded);
  }

  return {
    get isShowing() {
      return handles.length > 0;
    },
    /**
     * Loads the entrypoint and shows its trays.
     * @returns False when another process holds the guid.
     */
    async apply() {
      const wanted = await entrypoint();
      const guid = wanted[0]?.guid;
      if (guid === undefined) {
        throw new Error(NO_TRAY);
      }

      if (!claimed.has(guid)) {
        if (!claim({ guid })) {
          return false;
        }

        claimed.add(guid);
      }

      removeAll(handles);
      try {
        handles = show(wanted);
        trays = wanted;
      } catch (error) {
        handles = show(trays);
        throw error;
      }

      return true;
    }
  };
}

/**
 * Loads an entrypoint's bundle afresh on each call. Node keeps a module per
 * URL, so each load has its own; Bun ignores the URL's query and keeps a module
 * per file, so the file is dropped from its cache.
 * @param url The bundle's URL.
 */
export function entryLoader<TTray>(url: URL) {
  let version = 0;
  return async () => {
    version++;

    if (isBun()) {
      delete createRequire(import.meta.url).cache[fileURLToPath(url)];
    }

    const module: { default: TTray | readonly TTray[] } = await import(/* @vite-ignore */ `${url.href}?v=${version}`);
    return module.default;
  };
}

/**
 * Shows the trays and listens on `pipeName` for the dev server's requests to
 * load them again. The process that started this one, if it listens, is told
 * how the first load went.
 * @param options The pipe and what the trays are made with.
 */
export function serveLiveTray<TTray extends { readonly guid: string }>({ pipeName, ...options }: LiveTrayOptions<TTray> & {
  readonly pipeName: string;
}) {
  const live = liveTrays(options);
  let queue: Promise<unknown> = Promise.resolve();

  async function applied() {
    try {
      const isPrimary = await live.apply();
      const reply: TrayReply = isPrimary ? { ok: true } : {
        ok: false,
        error: TAKEN
      };
      return reply;
    } catch (error) {
      const reply: TrayReply = {
        ok: false,
        error: error instanceof Error ? error.message : String(error)
      };
      return reply;
    }
  }

  // One load at a time, in the order asked.
  function next() {
    const reply = queue.then(applied);
    queue = reply;
    return reply;
  }

  const server = createServer(socket => {
    socket.on("error", () => {});
    socket.once("data", async request => {
      if (String(request) !== UPDATE_REQUEST) {
        socket.destroy();
        return;
      }

      socket.end(JSON.stringify(await next()));
    });
  });
  // Another dev tray listens already: with nothing else to do, this process ends.
  server.on("error", () => process.disconnect?.());
  server.listen(pipeName, async () => {
    const reply = await next();
    const isTaken = !reply.ok && reply.error === TAKEN && !live.isShowing;
    if (isTaken) {
      server.close();
    }

    process.send?.(reply, () => process.disconnect?.());
  });
  return server;
}
