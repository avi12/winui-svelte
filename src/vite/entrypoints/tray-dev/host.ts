import { REMOVE_REQUEST, UPDATE_REQUEST } from "./protocol.ts";
import type { TrayReply } from "./protocol.ts";
import { isBun } from "#src/runtime/runtime-engine.js";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

/**
 * The tray process's side of the dev server, the kernel: it keeps running, holds
 * the pipe and the guid, and on request loads the generation's bundle again and
 * makes its icons anew from it. Bundled into the dev build of `tray.js` only.
 */
const TAKEN = "another tray holds this guid; quit it, then save again";
const NO_TRAY = "the entrypoint exports no tray";

/** One tray generation: the trays the entrypoint defines and how to show one. */
export interface TrayGeneration<TTray extends { readonly guid: string }> {
  readonly trays: readonly TTray[];
  /** Shows one tray. */
  readonly create: (tray: TTray) => { remove(): void };
}

/** What `serveLiveTray` makes the trays with. */
export interface LiveTrayOptions<TTray extends { readonly guid: string }> {
  /** The generation, as it is on disk now. */
  readonly load: () => Promise<TrayGeneration<TTray>>;
  /** Claims the right to be the one tray of a guid. */
  readonly claim: (options: { guid: string }) => boolean;
}

// The trays on screen, replaced as a whole. Whatever fails, the previous ones
// stay or come back.
function liveTrays<TTray extends { readonly guid: string }>({ load, claim }: LiveTrayOptions<TTray>) {
  const claimed = new Set<string>();
  let current: TrayGeneration<TTray> | undefined;
  let handles: readonly { remove(): void }[] = [];

  function removeAll(shown: readonly { remove(): void }[]) {
    for (const handle of shown) {
      handle.remove();
    }
  }

  function show({ trays, create }: TrayGeneration<TTray>) {
    const shown: { remove(): void }[] = [];
    try {
      for (const tray of trays) {
        shown.push(create(tray));
      }
    } catch (error) {
      removeAll(shown);
      throw error;
    }

    return shown;
  }

  return {
    get isShowing() {
      return handles.length > 0;
    },
    /** Takes every tray away. */
    clear() {
      removeAll(handles);
      handles = [];
    },
    /**
     * Loads the entrypoint and shows its trays.
     * @returns False when another process holds the guid.
     */
    async apply() {
      const generation = await load();
      const guid = generation.trays[0]?.guid;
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
        handles = show(generation);
        current = generation;
      } catch (error) {
        handles = current === undefined ? [] : show(current);
        throw error;
      }

      return true;
    }
  };
}

/**
 * Loads a generation's bundle afresh on each call. Node keeps a module per
 * URL, so each load has its own; Bun ignores the URL's query and keeps a module
 * per file, so the file is dropped from its cache.
 * @param url The bundle's URL.
 */
export function generationLoader<TTray extends { readonly guid: string }>(url: URL) {
  let version = 0;
  return async () => {
    version++;

    if (isBun()) {
      delete createRequire(import.meta.url).cache[fileURLToPath(url)];
    }

    const module: TrayGeneration<TTray> = await import(/* @vite-ignore */ `${url.href}?v=${version}`);
    return module;
  };
}

/**
 * Shows the trays and listens on `pipeName` for the dev server's requests to
 * load them again. The process that started this one, if it listens, is told
 * how the first load went.
 * @param options The pipe, what the trays are made with, and `end`, which ends
 * the process once the dev server asked for the trays to go away.
 */
export function serveLiveTray<TTray extends { readonly guid: string }>({ pipeName, end, ...options }: LiveTrayOptions<TTray> & {
  readonly pipeName: string;
  readonly end: () => void;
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

  async function removed() {
    await queue;
    live.clear();
    // No longer listening: a tray that is asked for from now on starts anew
    server.close();
    const reply: TrayReply = { ok: true };
    return reply;
  }

  const server = createServer(socket => {
    socket.on("error", () => {});
    socket.once("data", async request => {
      switch (String(request)) {
        case UPDATE_REQUEST:
          socket.end(JSON.stringify(await next()));
          return;
        case REMOVE_REQUEST:
          socket.end(JSON.stringify(await removed()), end);
          return;
        default:
          socket.destroy();
      }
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
