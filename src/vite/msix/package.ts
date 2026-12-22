import { appxManifest, LOGO_PATH, MANIFEST_NAME } from "./manifest.ts";
import { type AppIdentityOptions, appSchema, type PackageAppOptions, PackageLayout, packageSchema } from "./options.ts";
import { stageShellServer } from "./shell-server.ts";
import { assertPublisherMatches, removeSignature, signFile, winappAt } from "./winapp.ts";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";

// The executable `buildApp` made is in the folder already, and a file cannot be copied over itself.
async function copyRuntime({ runtimeExecutable, executablePath }: {
  runtimeExecutable: string;
  executablePath: string;
}) {
  const isInPlace = path.resolve(runtimeExecutable).toLowerCase() === executablePath.toLowerCase();
  if (!isInPlace) {
    await copyFile(runtimeExecutable, executablePath);
  }
}

// Puts into the app's folder what its identity needs: a copy of the runtime
// under the app's own name, the logo and the manifest.
async function stage({ app, layout }: {
  app: z.infer<typeof appSchema>;
  layout: PackageLayout;
}) {
  const { appDirectory, logo, runtimeExecutable, winappExecutable, ...manifest } = app;
  const folder = path.resolve(appDirectory);
  const executablePath = path.join(folder, manifest.executableName);
  const manifestPath = path.join(folder, MANIFEST_NAME);
  const logoPath = path.join(folder, LOGO_PATH);
  const text = appxManifest({
    ...manifest,
    layout
  });
  await mkdir(path.dirname(logoPath), { recursive: true });
  await Promise.all([
    copyRuntime({
      runtimeExecutable,
      executablePath
    }),
    copyFile(logo, logoPath),
    writeFile(manifestPath, text)
  ]);
  const serverPaths = await stageShellServer({
    folder,
    architecture: manifest.architecture,
    extensions: manifest.extensions,
    executableName: manifest.executableName,
    parameters: manifest.parameters ?? "",
    logo
  });
  return {
    serverPaths,
    folder,
    executablePath,
    manifestPath,
    winapp: winappAt({ executable: winappExecutable })
  };
}

/**
 * Gives the app's folder a sparse package identity for development: copies the
 * runtime into it, writes the manifest, embeds the identity into the copy and
 * registers it for the current user (`winapp create-debug-identity`, which
 * needs Developer Mode). Remove it with
 * `Get-AppxPackage <identity.name> | Remove-AppxPackage`. Run the app as
 * `<executablePath> main.js`.
 *
 * @param options - The built app's folder, its identity and logo.
 * @returns The executable and manifest written.
 */
export async function registerAppIdentity({ isRegistrationSkipped = false, ...options }: AppIdentityOptions) {
  const app = appSchema.parse(options);
  const { executablePath, manifestPath, winapp } = await stage({
    app,
    layout: PackageLayout.SPARSE
  });
  await removeSignature({
    winapp,
    file: executablePath
  });
  const registration = isRegistrationSkipped ? ["--no-install"] : [];
  // winapp registers a copy of the manifest under its working directory's
  // `.winapp/debug`: one per identity, or two apps overwrite each other's
  const directory = path.resolve(".winapp", "identities", app.identity.name);
  await mkdir(directory, { recursive: true });
  await winapp({
    directory,
    commandArguments: ["create-debug-identity", executablePath, "--manifest", manifestPath, "--keep-identity", ...registration]
  });
  return {
    executablePath,
    manifestPath
  };
}

/**
 * Turns a built app (`buildApp`'s output) into an MSIX: copies the runtime into
 * the folder, writes the manifest, embeds the identity into the copy (sparse only), packs,
 * and signs the copy and then the package when a certificate is given. Without
 * one the package is unsigned (for the Store or another signing step). Nothing
 * is installed and no certificate is added to a store.
 *
 * @param options - The app, the package's path, its layout and certificate.
 * @returns The files written and whether they are signed.
 */
export async function packageApp(options: PackageAppOptions) {
  const { layout, packagePath, certificate, timestampUrl, ...app } = packageSchema.parse(options);
  const publisher = app.identity.publisher;
  if (certificate !== undefined) {
    await assertPublisherMatches({
      winapp: winappAt({ executable: app.winappExecutable }),
      certificate,
      publisher
    });
  }

  const { folder, executablePath, manifestPath, serverPaths, winapp } = await stage({
    app,
    layout
  });
  const isSparse = layout === PackageLayout.SPARSE;
  // A sparse package's executable is outside it, so it names its identity
  // itself; before signing, since embedding rewrites the file.
  if (isSparse) {
    await removeSignature({
      winapp,
      file: executablePath
    });
    await winapp({ commandArguments: ["embed-identity", executablePath, "--manifest", manifestPath] });
  }

  if (certificate !== undefined) {
    // One at a time: each signing may unlock the certificate's key
    for (const file of [executablePath, ...serverPaths]) {
      await signFile({
        winapp,
        file,
        certificate,
        timestampUrl
      });
    }
  }

  const output = path.resolve(packagePath);
  const input = isSparse
    ? [manifestPath]
    : [folder, "--manifest", manifestPath, "--exe", app.executableName, "--skip-pri"];
  await mkdir(path.dirname(output), { recursive: true });
  await winapp({ commandArguments: ["package", ...input, "--output", output, "--no-sign"] });

  if (certificate !== undefined) {
    await signFile({
      winapp,
      file: output,
      certificate,
      timestampUrl
    });
  }

  return {
    packagePath: output,
    executablePath,
    manifestPath,
    isSigned: certificate !== undefined
  };
}
