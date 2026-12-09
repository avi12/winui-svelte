import { execFile } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

// A saved .cs file builds its project; the window then puts the new assembly in
// place of the loaded one. A loaded assembly is locked and loaded once, so each
// build is copied to a folder of its own.
const SOURCE = /\.cs$/u;
const PROJECT = /\.csproj$/u;
const GENERATED_FOLDERS = new Set(["bin", "obj"]);
const SETTLE_MILLISECONDS = 300;

function projectOf({ file, root }: {
  readonly file: string;
  readonly root: string;
}) {
  const isGenerated = path.relative(root, file).split(path.sep).some(part => GENERATED_FOLDERS.has(part));
  if (isGenerated) {
    return undefined;
  }

  let folder = path.dirname(file);
  while (!path.relative(root, folder).startsWith("..")) {
    const project = readdirSync(folder).find(name => PROJECT.test(name));
    if (project !== undefined) {
      return path.join(folder, project);
    }

    const parent = path.dirname(folder);
    if (parent === folder) {
      break;
    }

    folder = parent;
  }

  return undefined;
}

async function build(project: string) {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-svelte-cs-"));
  const output = path.join(folder, "build");
  const result = path.join(folder, "target.txt");
  await promisify(execFile)("dotnet", [
    "build",
    project,
    "--disable-build-servers",
    `-p:OutDir=${output}${path.sep}`,
    // With a property asked for, MSBuild runs only the targets named.
    "-t:Build",
    "-getProperty:TargetPath",
    `-getResultOutputFile:${result}`
  ], { windowsHide: true });
  return readFileSync(result, "utf8").trim();
}

// MSBuild reports errors on stdout, which execFile's error only carries beside its message.
function describeFailure(error: unknown) {
  if (error instanceof Error && "stdout" in error) {
    return `${error.message}\n${String(error.stdout)}`;
  }

  return String(error);
}

/** Builds the C# project of a changed file under `root`, one build of a project at a time. */
export function dotnetRebuilder({ root, report, rebuilt }: {
  readonly root: string;
  readonly report: (line: string) => void;
  readonly rebuilt: (assemblyPath: string) => void;
}) {
  const timers = new Map<string, NodeJS.Timeout>();
  const builds = new Map<string, Promise<void>>();

  async function run(project: string) {
    try {
      rebuilt(await build(project));
    } catch (error) {
      report(`[vite] ${project} did not build; the window goes on with the code it had\n${describeFailure(error)}`);
    }
  }

  return (file: string) => {
    const project = SOURCE.test(file) ? projectOf({
      file,
      root: path.resolve(root)
    }) : undefined;
    if (project === undefined) {
      return;
    }

    clearTimeout(timers.get(project));
    timers.set(
      project, setTimeout(() => {
      builds.set(project, (builds.get(project) ?? Promise.resolve()).then(() => run(project)));
    }, SETTLE_MILLISECONDS)
    );
  };
}
