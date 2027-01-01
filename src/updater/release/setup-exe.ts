import { execFile } from "node:child_process";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { promisify } from "node:util";

import { parseVersion } from "./version.ts";

const runFile = promisify(execFile);

/** What `winui_svelte_setup::embedded!` reads at `cargo build`; a Rust test holds the two to the same names */
const SETUP_ENV = {
  FEED_URL: "WINUI_SVELTE_SETUP_FEED_URL",
  VERSION: "WINUI_SVELTE_SETUP_VERSION"
} as const;
const SETUP_SUFFIX = "setup";
const EXE_EXTENSION = ".exe";

/**
 * Builds an app's one-click setup (a binary crate on `winui-svelte-setup`) twice, with the feed address, and for one
 * the version, compiled in: `<name>-<version>.exe` installs exactly that release and `<name>-setup.exe` the newest.
 * Run it after `createRelease`, with the same name, version and folder, so the exes sit beside the zip they install;
 * Cargo rebuilds whenever either variable changes.
 *
 * @param options - The setup crate's folder and binary name, the feed's `releases.json` URL, the release's name and
 *   version, and the folder to write into.
 * @returns The two files written.
 */
export async function buildSetupExes({ crateDirectory, binaryName, feedUrl, name, version, outputDirectory }: {
  crateDirectory: string;
  binaryName: string;
  feedUrl: string;
  name: string;
  version: string;
  outputDirectory: string;
}) {
  parseVersion(version);
  const isFeedMissing = feedUrl.length === 0;
  if (isFeedMissing) {
    throw new Error("buildSetupExes needs the feed URL: a setup without one cannot install anything");
  }

  await mkdir(outputDirectory, {
    recursive: true
  });
  const built = path.join(crateDirectory, "target", "release", `${binaryName}${EXE_EXTENSION}`);
  const builds = [
    {
      file: `${name}-${version}${EXE_EXTENSION}`,
      pinnedVersion: version
    },
    {
      file: `${name}-${SETUP_SUFFIX}${EXE_EXTENSION}`,
      pinnedVersion: ""
    }
  ];
  const files: string[] = [];
  for (const { file, pinnedVersion } of builds) {
    await runFile("cargo", ["build", "--release"], {
      cwd: crateDirectory,
      windowsHide: true,
      env: {
        ...process.env,
        [SETUP_ENV.FEED_URL]: feedUrl,
        [SETUP_ENV.VERSION]: pinnedVersion
      }
    });
    const destination = path.join(outputDirectory, file);
    await copyFile(built, destination);
    files.push(destination);
  }

  return files;
}
