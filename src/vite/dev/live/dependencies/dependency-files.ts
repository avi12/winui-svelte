/** The files a package manager writes as it finishes, beside the app's manifest. */
const LOCKFILES = ["bun.lock", "bun.lockb", "pnpm-lock.yaml", "package-lock.json", "yarn.lock"] as const;

/** The names of the files whose write asks the module server to start again in place. */
export const DEPENDENCY_FILES: ReadonlySet<string> = new Set(["package.json", ...LOCKFILES]);
