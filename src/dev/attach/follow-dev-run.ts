import { devRunFilePath, DevRunIgnored, inspectDevRun, isAlive } from "#src/dev/workers/dev-run-file.js";
import { reportIgnoredDevRun } from "./dev-log.ts";
import type { FSWatcher } from "node:fs";
import { existsSync, watch } from "node:fs";
import path from "node:path";
import { clearDevRunVariables, DEV_ATTACHED_ENV, DEV_ENTRIES_ENV, devRunVariables } from "./dev-variables.ts";

declare global {
  /** The app's id (`manifest.id` of winui.config.ts), which `winui build` writes into the bundle; undeclared elsewhere. */
  var __WINUI_APP_ID__: string | undefined;
}

// How many folders above the dev run folder may be watched while it does not exist yet:
// `winui-svelte` and `%LOCALAPPDATA%` itself
const ANCESTORS_WATCHED = 2;

/** What this realm follows: the dev run it attached from the file, if any. */
interface Following {
  readonly appId: string;
  readonly file: string;
  attached: {
    readonly pid: number;
    readonly key: string;
  } | undefined;
  watcher: FSWatcher | undefined;
  /** The last reason reported, so a file that changes without a new reason is not reported again. */
  reported: string | undefined;
}

/** What a realm follows, and who listens. */
interface Follower {
  following: Following | undefined;
  hasStarted: boolean;
  readonly listeners: Set<() => void>;
}

// Not through realmSlot: that module is package code, which the hot swap
// rewrites to import its runtime, and the runtime imports this module, so the
// import would be a cycle that reaches the runtime before it is initialised.
const FOLLOWER_KEY = Symbol.for("winui-svelte.dev.follower");

function isFollower(value: unknown): value is Follower {
  return typeof value === "object" && value !== null && "hasStarted" in value && "listeners" in value && value.listeners instanceof Set;
}

// One per realm: a thread loaded from a dev run holds this package twice (its
// bundle's copy, which carries the app id, and the one the module server had
// Node load), and only the bundle's may decide what the thread follows
function follower() {
  const existing: unknown = Object.getOwnPropertyDescriptor(globalThis, FOLLOWER_KEY)?.value;
  if (isFollower(existing)) {
    return existing;
  }

  const created: Follower = {
    following: undefined,
    hasStarted: false,
    listeners: new Set()
  };
  Object.defineProperty(globalThis, FOLLOWER_KEY, { value: created });
  return created;
}

function bakedAppId() {
  return typeof __WINUI_APP_ID__ === "string" ? __WINUI_APP_ID__ : undefined;
}

// Reads the file again; attaches, switches or detaches when the run it names changed
function refresh(state: Following) {
  const inspected = inspectDevRun({ appId: state.appId });
  const found = "ignored" in inspected ? undefined : inspected;
  if ("ignored" in inspected) {
    const reason = `${inspected.ignored.reason} ${inspected.ignored.detail}`;
    const isNew = reason !== state.reported;
    if (isNew) {
      state.reported = reason;
      reportIgnoredDevRun({
        ignored: inspected.ignored,
        appId: state.appId
      });
    }
  } else {
    state.reported = undefined;
  }

  const key = found === undefined ? undefined : JSON.stringify(found.config);
  const isSame = key === state.attached?.key;
  if (isSame) {
    return;
  }

  clearDevRunVariables(process.env);
  state.attached = undefined;

  if (found !== undefined && key !== undefined) {
    Object.assign(process.env, devRunVariables(found.config), { [DEV_ATTACHED_ENV]: "1" });
    state.attached = {
      pid: found.pid,
      key
    };
  }

  for (const listener of follower().listeners) {
    listener();
  }
}

// The nearest folder that exists, from the dev run folder up: a folder made
// later is followed down as it appears. No timer runs: only a change wakes it
function watchFolder(state: Following) {
  const target = path.dirname(state.file);
  const candidates = Array.from({ length: ANCESTORS_WATCHED + 1 }, (_, depth) => path.resolve(target, ...Array<string>(depth).fill("..")));
  const folder = candidates.find(candidate => existsSync(candidate));
  if (folder === undefined) {
    return;
  }

  const isTarget = folder === target;
  const watcher = watch(folder, { persistent: false }, (_, changed) => {
    if (isTarget) {
      const isOwnFile = changed === null || changed === path.basename(state.file);
      if (isOwnFile) {
        refresh(state);
      }

      return;
    }

    const below = candidates[candidates.indexOf(folder) - 1];
    const isMade = below !== undefined && existsSync(below);
    if (isMade) {
      watcher.close();
      state.watcher = undefined;
      watchFolder(state);
      refresh(state);
    }
  });
  watcher.on("error", () => {
    watcher.close();
    state.watcher = undefined;
  });
  state.watcher = watcher;
}

/**
 * Follows the dev run published for this app: on the first read of a dev part
 * (never at import), an app that `winui build` bundled with its id and that
 * was started without a dev run's variables reads the dev run file, then
 * watches its folder, so a dev run started later is attached and one that
 * ends (its file removed, or its process gone, noticed at the next read) is
 * detached. A bundle without an id, or a process started by a dev run, does
 * nothing.
 *
 * @param environment - The environment a dev part reads; only this process's own is followed.
 */
export function followDevRun(environment: NodeJS.ProcessEnv) {
  const isOwnEnvironment = environment === process.env;
  if (!isOwnEnvironment) {
    return;
  }

  const realm = follower();
  const { following } = realm;
  if (realm.hasStarted) {
    const attached = following?.attached;
    const isEnded = attached !== undefined && !isAlive(attached.pid);
    if (isEnded && following !== undefined) {
      refresh(following);
    }

    return;
  }

  realm.hasStarted = true;
  const appId = bakedAppId();
  // A run that started the app gave it the variables; ones an attach published (a worker inherits them) do not count
  const isStarted = environment[DEV_ENTRIES_ENV] !== undefined && environment[DEV_ATTACHED_ENV] === undefined;
  if (isStarted) {
    return;
  }

  if (appId === undefined) {
    reportIgnoredDevRun({
      ignored: {
        reason: DevRunIgnored.NO_APP_ID,
        detail: ""
      },
      appId
    });
    return;
  }

  const started: Following = {
    appId,
    file: devRunFilePath({ appId }),
    attached: undefined,
    watcher: undefined,
    reported: undefined
  };
  realm.following = started;
  refresh(started);
  watchFolder(started);
}

/**
 * Calls `listener` each time the followed dev run is attached, switched or
 * detached (`followDevRun`), for a dev part that must start or stop with it.
 *
 * @param listener - Called after the variables changed.
 * @returns A function that stops calling it.
 */
export function onDevRunChange(listener: () => void) {
  const { listeners } = follower();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
