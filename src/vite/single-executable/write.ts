import { manifestResource } from "./application-manifest.ts";
import { BLOB_RESOURCE, setBlobFuse } from "./embedded-blob.ts";
import { ResourceType, writeResources } from "./native.ts";
import type { Resource } from "./native.ts";
import { checkNodeExecutable, runNode } from "./node-executable.ts";
import type { ExecutableOptions } from "./options.ts";
import { setGuiSubsystem, withoutSignature } from "./pe-image.ts";
import { entryFile, IMPORTER_FILE, IMPORTER_SOURCE, stubSource } from "./stub.ts";
import { writeSelfContainedRuntime } from "#src/vite/runtime/self-contained/write.js";
import type { SelfContainedOptions } from "#src/vite/runtime/self-contained/write.js";
import { existsSync } from "node:fs";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

// A copy of node.exe with a small script embedded in it that imports the built
// app from its own folder. The order matters: the signature is checked first
// and removed before any other change, which would leave it corrupted, and
// Node's own builder comes last, since it copies the file it is given.

const DEFAULT_ENTRY = "main";
const SCRIPT_EXTENSION = ".js";
const EXECUTABLE_NAME = /^[^\\/:*?"<>|]+\.exe$/iu;
const NEUTRAL_LANGUAGE = 0;

function assertFileName(fileName: string) {
  const isFileName = EXECUTABLE_NAME.test(fileName);
  if (!isFileName) {
    throw new Error(`executable.fileName is "${fileName}": it takes a file name ending in .exe, since the executable sits beside the built files`);
  }
}

function assertEntries({ entries, entryFiles }: {
  readonly entries: readonly string[];
  readonly entryFiles: readonly string[];
}) {
  const missing = entries.find(entry => !entryFiles.includes(entryFile(entry)));
  const isMissing = missing !== undefined;
  if (isMissing) {
    throw new Error(`executable names the entry "${missing}", which this build did not write; it wrote ${entryFiles.join(", ")}`);
  }
}

async function writeConfig({ folder, output, executable, stub }: {
  readonly folder: string;
  readonly output: string;
  readonly executable?: string;
  readonly stub: string;
}) {
  const main = path.join(folder, "stub.cjs");
  const config = path.join(folder, "sea-config.json");
  await Promise.all([
    writeFile(main, stub),
    writeFile(
      config, JSON.stringify({
      main,
      output,
      executable,
      disableExperimentalSEAWarning: true
    })
    )
  ]);
  return config;
}

// Node 25.5 and later: Node embeds the script into the prepared copy itself.
async function buildWithNode({ nodeExecutable, executable, stub, folder }: {
  readonly nodeExecutable: string;
  readonly executable: string;
  readonly stub: string;
  readonly folder: string;
}) {
  const output = path.join(folder, "app.exe");
  const config = await writeConfig({
    folder,
    output,
    executable,
    stub
  });
  await runNode({
    nodeExecutable,
    commandArguments: ["--build-sea", config]
  });
  await copyFile(output, executable);
}

// Node 24: Node makes the blob, and the caller writes it as a resource.
async function blobResource({ nodeExecutable, stub, folder }: {
  readonly nodeExecutable: string;
  readonly stub: string;
  readonly folder: string;
}) {
  const output = path.join(folder, "app.blob");
  const config = await writeConfig({
    folder,
    output,
    stub
  });
  await runNode({
    nodeExecutable,
    commandArguments: ["--experimental-sea-config", config]
  });
  return {
    type: ResourceType.RAW_DATA,
    name: BLOB_RESOURCE,
    language: NEUTRAL_LANGUAGE,
    data: await readFile(output)
  } satisfies Resource;
}

// The program the executable starts as: Node, or the self-contained app's copy of it.
async function sourceProgram({ nodeExecutable, manifest, executable, selfContained }: {
  readonly nodeExecutable: string;
  readonly manifest: string | undefined;
  readonly executable: string;
  readonly selfContained: SelfContainedOptions | undefined;
}) {
  const resources: Resource[] = [];
  const isSelfContained = selfContained !== undefined;
  if (isSelfContained) {
    return {
      program: await writeSelfContainedRuntime({
        ...selfContained,
        outDirectory: path.dirname(executable),
        executableName: path.basename(executable),
        nodeExecutable,
        manifest
      }),
      resources
    };
  }

  const hasManifest = manifest !== undefined;
  if (hasManifest) {
    resources.push(manifestResource(await readFile(manifest)));
  }

  return {
    program: nodeExecutable,
    resources
  };
}

// What the embedded script imports the app through. Without a package.json of
// its own, a folder above the installed app could say the files are CommonJS.
async function writeModuleFiles(folder: string) {
  await writeFile(path.join(folder, IMPORTER_FILE), IMPORTER_SOURCE);
  const packageFile = path.join(folder, "package.json");
  if (!existsSync(packageFile)) {
    await writeFile(packageFile, `${JSON.stringify({ type: "module" })}\n`);
  }
}

/**
 * Writes the app's executable beside its built files.
 *
 * @param options - The app's folder, the output folder and the files built into
 *   it, `buildApp`'s `executable`, and its `selfContained`, whose runtime the
 *   executable then declares.
 * @returns The files written, relative to the output folder.
 */
export async function writeSingleExecutable({ root, outDirectory, files, executable: options, selfContained }: {
  readonly root: string;
  readonly outDirectory: string;
  readonly files: readonly string[];
  readonly executable: ExecutableOptions;
  readonly selfContained?: SelfContainedOptions | undefined;
}) {
  const { fileName, entry = DEFAULT_ENTRY, hostModes = [] } = options;
  const entryFiles = files.filter(file => path.extname(file) === SCRIPT_EXTENSION && path.basename(file) === file);
  assertFileName(fileName);
  assertEntries({
    entries: [entry, ...hostModes.map(mode => mode.entry)],
    entryFiles
  });
  const nodeExecutable = path.resolve(root, options.nodeExecutable);
  const { canBuildExecutable } = await checkNodeExecutable(nodeExecutable);
  const outputFolder = path.resolve(outDirectory);
  const executable = path.join(outputFolder, fileName);
  const folder = await mkdtemp(path.join(tmpdir(), "winui-svelte-executable-"));
  const embedding = {
    nodeExecutable,
    folder,
    stub: stubSource({
      entry,
      hostModes,
      entryFiles
    })
  };
  try {
    const { program, resources } = await sourceProgram({
      nodeExecutable,
      manifest: options.manifest === undefined ? undefined : path.resolve(root, options.manifest),
      executable,
      selfContained
    });
    const image = withoutSignature(await readFile(program));
    setGuiSubsystem(image);

    if (!canBuildExecutable) {
      setBlobFuse(image);
      resources.push(await blobResource(embedding));
    }

    await writeFile(executable, image);
    writeResources({
      file: executable,
      resources
    });

    if (canBuildExecutable) {
      await buildWithNode({
        ...embedding,
        executable
      });
    }

    await writeModuleFiles(outputFolder);
  } finally {
    await rm(folder, {
      recursive: true,
      force: true
    });
  }

  return [fileName, IMPORTER_FILE];
}
