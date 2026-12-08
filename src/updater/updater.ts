import { appFolder, installedVersions, packagesFolder } from "./install/install-layout.ts";
import { stageRelease } from "./release/stage-release.ts";
import type { Release } from "./release/update-feed.ts";
import { fetchFeed, newestRelease } from "./release/update-feed.ts";
import { lockPath, withUpdateLock } from "./install/update-lock.ts";
import { compareVersions } from "./release/version.ts";
import { spawn } from "node:child_process";
import { readdir, rm } from "node:fs/promises";
import path from "node:path";

const APPLY_SWITCH = "--apply";

/** What `Updater` takes. */
export interface UpdaterOptions {
  /** The install root, for example `%LOCALAPPDATA%\MyApp`; each version gets an `app-x.y.z` folder in it. */
  readonly root: string;

  /** The address of `releases.json`; the zips are fetched from the same folder. */
  readonly feedUrl: string;

  /** The version that is running now. */
  readonly currentVersion: string;

  /** The executable inside a version's folder that `restart` starts, relative to that folder. */
  readonly executable: string;

  /**
   * The stable launcher in the install root (the Rust crate
   * `winui-svelte-launcher`). When given, `restart` hands over to it with
   * `--apply <pid>`: it waits for this process to end, starts the newest
   * version and rolls back to the previous one if that fails to start.
   */
  readonly launcher?: string;

  /** Stands in for the global `fetch`; the tests give one. */
  readonly fetch?: typeof fetch;
}

/**
 * Squirrel-style updates for a per-user install: versions sit side by side in
 * `app-x.y.z` folders under one root, a new one is downloaded, verified and
 * unpacked next to the running one, and `restart` starts it. No installer, no
 * administrator rights, no certificate.
 */
export class Updater {
  private readonly options: UpdaterOptions;

  constructor(options: UpdaterOptions) {
    this.options = options;
  }

  /**
   * Asks the feed for a newer release.
   *
   * @returns The release, or undefined when the running version is the newest.
   */
  async checkForUpdate() {
    const { feedUrl, currentVersion, fetch: fetchImpl } = this.options;
    const feed = await fetchFeed({
      url: feedUrl,
      ...fetchImpl && {
        fetch: fetchImpl
      }
    });
    const newest = newestRelease(feed);
    const isNewer = newest !== undefined && compareVersions({
      left: newest.version,
      right: currentVersion
    }) > 0;
    return isNewer ? newest : undefined;
  }

  /**
   * Downloads and unpacks a release beside the running version.
   *
   * @param release - A release from `checkForUpdate`.
   * @returns The folder of the new version.
   */
  stage(release: Release) {
    const { root, feedUrl, fetch: fetchImpl } = this.options;
    return withUpdateLock({
      root,
      run: () => stageRelease({
        root,
        baseUrl: feedUrl,
        release,
        ...fetchImpl && {
          fetch: fetchImpl
        }
      })
    });
  }

  /**
   * Checks, then stages when there is something newer.
   *
   * @returns The staged release, or undefined when already current.
   */
  async update() {
    const release = await this.checkForUpdate();
    const isCurrent = release === undefined;
    if (isCurrent) {
      return undefined;
    }

    await this.stage(release);
    return release;
  }

  /**
   * Starts the staged version, detached, so the caller can exit right after:
   * through the launcher when one is configured (it waits for this process and
   * can roll back), else the version's own executable.
   *
   * @param options - The version to start and the arguments to give it.
   */
  restart({ version, args = [] }: {
    version: string;
    args?: readonly string[];
  }) {
    const { root, executable, launcher } = this.options;
    const folder = appFolder({
      root,
      version
    });
    const hasLauncher = launcher !== undefined;
    const program = hasLauncher ? launcher : path.join(folder, executable);
    const programArguments = hasLauncher ? [APPLY_SWITCH, String(process.pid), ...args] : args;
    const child = spawn(program, programArguments, {
      cwd: hasLauncher ? root : folder,
      detached: true,
      stdio: "ignore"
    });
    child.unref();
  }

  /**
   * Removes every version except the running one and the newest installed;
   * a folder still in use stays for the next run. Downloaded zips are deleted too.
   */
  async prune() {
    const { root, currentVersion } = this.options;
    const versions = await installedVersions(root);
    const newest = versions[0];
    const removals = versions
      .filter(version => version !== currentVersion && version !== newest)
      .map(version => rm(
        appFolder({
          root,
          version
        }), {
          recursive: true,
          force: true
        }
      ).catch(() => undefined));
    await Promise.all(removals);
    await this.clearPackages();
  }

  private async clearPackages() {
    const { root } = this.options;
    const folder = packagesFolder(root);
    const names = await readdir(folder).catch(() => []);
    const removals = names
      .map(name => path.join(folder, name))
      .filter(file => file !== lockPath(root))
      .map(file => rm(file, {
        force: true
      }).catch(() => undefined));
    await Promise.all(removals);
  }
}
