import type { SigningCertificate } from "./options.ts";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

// The one place winapp is run. Its command line can hold a certificate
// password, so a failure never carries the command line or the original error,
// and the password is struck out of what winapp printed.

const CLI_PACKAGE = "@microsoft/winappcli";
const REDACTED = "***";
const OUTPUT_LIMIT = 16_777_216;

const failureSchema = z.object({
  stdout: z.string().catch(""),
  stderr: z.string().catch("")
});
const certificateInfoSchema = z.object({ subject: z.string() });
const run = promisify(execFile);

function installedWinapp() {
  try {
    const manifest = createRequire(import.meta.url).resolve(`${CLI_PACKAGE}/package.json`);
    return path.join(path.dirname(manifest), "bin", `win-${process.arch}`, "winapp.exe");
  } catch {
    throw new Error(`${CLI_PACKAGE} is not installed: add it to your devDependencies, or pass winappExecutable`);
  }
}

/** Runs one winapp command and returns what it printed. */
export type Winapp = ReturnType<typeof winappAt>;

/**
 * The winapp command line, run without a shell.
 *
 * @param options - `executable`: winapp.exe, the installed package's by default.
 * @returns The function that runs a command.
 */
export function winappAt({ executable = installedWinapp() }: { executable?: string | undefined }) {
  return async ({ commandArguments, secret, directory }: {
    commandArguments: string[];
    /** Where winapp runs, and so where it writes `.winapp`. */
    directory?: string | undefined;
    secret?: string | undefined;
  }) => {
    try {
      const { stdout } = await run(executable, commandArguments, {
        cwd: directory,
        windowsHide: true,
        maxBuffer: OUTPUT_LIMIT
      });
      return stdout;
    } catch (error) {
      const { stdout, stderr } = failureSchema.catch({
        stdout: "",
        stderr: ""
      }).parse(error);
      const printed = `${stdout}\n${stderr}`.trim();
      const safe = secret ? printed.replaceAll(secret, REDACTED) : printed;
      // No cause: the original error's message is the whole command line.
      throw new Error(`winapp ${commandArguments[0] ?? ""} failed: ${safe}`);
    }
  };
}

/**
 * Takes the Authenticode signature off an executable. Editing a signed one
 * (node.exe is signed) leaves a file signtool then refuses with 0x800700C1.
 *
 * @param options - The runner and the file.
 */
export async function removeSignature({ winapp, file }: {
  winapp: Winapp;
  file: string;
}) {
  try {
    await winapp({ commandArguments: ["tool", "signtool", "remove", "/s", file] });
  } catch {
    // An unsigned executable has nothing to remove, which signtool calls a failure.
  }
}

/**
 * Signs a file. A thumbprint is read from the user's store; nothing is added to any store.
 *
 * @param options - The runner, the file, the certificate and a timestamp server.
 */
export async function signFile({ winapp, file, certificate, timestampUrl }: {
  winapp: Winapp;
  file: string;
  certificate: SigningCertificate;
  timestampUrl?: string | undefined;
}) {
  if ("thumbprint" in certificate) {
    const timestamp = timestampUrl === undefined ? [] : ["/tr", timestampUrl, "/td", "SHA256"];
    await winapp({
      commandArguments: ["tool", "signtool", "sign", "/fd", "SHA256", "/sha1", certificate.thumbprint, ...timestamp, file]
    });
    return;
  }

  const timestamp = timestampUrl === undefined ? [] : ["--timestamp", timestampUrl];
  // Always passed: left out, winapp tries the password "password".
  await winapp({
    commandArguments: ["sign", file, certificate.path, "--password", certificate.password ?? "", ...timestamp],
    secret: certificate.password
  });
}

/**
 * Throws unless a PFX file's subject is the manifest's publisher, which signing requires.
 *
 * @param options - The runner, the certificate and the publisher.
 */
export async function assertPublisherMatches({ winapp, certificate, publisher }: {
  winapp: Winapp;
  certificate: SigningCertificate;
  publisher: string;
}) {
  if ("thumbprint" in certificate) {
    return;
  }

  const printed = await winapp({
    commandArguments: ["cert", "info", certificate.path, "--password", certificate.password ?? "", "--json"],
    secret: certificate.password
  });
  const { subject } = certificateInfoSchema.parse(JSON.parse(printed));
  const isSamePublisher = subject === publisher;
  if (!isSamePublisher) {
    throw new Error(`identity.publisher is "${publisher}" but the certificate's subject is "${subject}": they must be equal`);
  }
}
