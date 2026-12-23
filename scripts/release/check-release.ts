import { uncommittedFiles } from "./uncommitted.ts";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

// Whether HEAD can be released, before the GitHub release that publishes it
// (.github/workflows/publish.yml): what is here is committed and pushed, the
// version is a new one, and CI is green on this very commit. CI's consumer
// jobs have then used the package's tarball in a fresh app.
//
//   bun run check:release

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const REMOTE_BRANCH = "origin/main";
const SUCCESS = "success";
const versionSchema = z.object({ version: z.string() });
const runsSchema = z.array(
  z.object({
    status: z.string(),
    conclusion: z.string(),
    url: z.string()
  })
);

function output({ command, args }: {
  readonly command: string;
  readonly args: readonly string[];
}) {
  return execFileSync(command, [...args], {
    cwd: PACKAGE_ROOT,
    encoding: "utf8"
  }).trim();
}

function versionIn(file: string) {
  return versionSchema.parse(JSON.parse(readFileSync(path.join(PACKAGE_ROOT, file), "utf8"))).version;
}

function ciProblem(commit: string) {
  const [run] = runsSchema.parse(
    JSON.parse(
      output({
        command: "gh",
        args: ["run", "list", "--workflow", "ci.yml", "--commit", commit, "--limit", "1", "--json", "status,conclusion,url"]
      })
    )
  );
  if (run === undefined) {
    return "CI has not run on this commit";
  }

  return run.conclusion === SUCCESS ? undefined : `CI is ${run.conclusion === "" ? run.status : run.conclusion} on this commit: ${run.url}`;
}

function problems() {
  const found: string[] = [];
  const uncommitted = uncommittedFiles();
  if (uncommitted.length > 0) {
    found.push(`in no commit:\n${uncommitted.join("\n")}`);
  }

  execFileSync("git", ["fetch", "--quiet", "--tags", "origin"], { cwd: PACKAGE_ROOT });
  const commit = output({
    command: "git",
    args: ["rev-parse", "HEAD"]
  });
  const pushed = output({
    command: "git",
    args: ["rev-parse", REMOTE_BRANCH]
  });
  if (commit !== pushed) {
    found.push(`HEAD is not ${REMOTE_BRANCH}`);
  }

  const version = versionIn("package.json");
  if (versionIn("web-types.json") !== version) {
    found.push("web-types.json has another version: run bun run gen:components");
  }

  const tag = output({
    command: "git",
    args: ["tag", "--list", `v${version}`]
  });
  if (tag !== "") {
    found.push(`${version} is released already`);
  }

  const failure = ciProblem(commit);
  if (failure !== undefined) {
    found.push(failure);
  }

  return found;
}

const found = problems();
for (const problem of found) {
  process.stderr.write(`${problem}\n`);
}

process.stdout.write(found.length === 0 ? `v${versionIn("package.json")} can be released\n` : "not ready to release\n");
process.exitCode = found.length === 0 ? 0 : 1;
