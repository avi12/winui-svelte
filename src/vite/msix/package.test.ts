import { ExtensionKind, PackageLayout } from "./options.ts";
import { packageApp } from "./package.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

// Runs the real winapp over a folder in the temp directory. Nothing is
// installed or registered. The throwaway certificate is made in memory and
// written to a PFX there, never added to a store.

const TIMEOUT_MILLISECONDS = 300_000;
const SUBJECT = "CN=WinuiSvelteThrowaway";
const PASSWORD = "throwaway-password";
// A 1 by 1 transparent PNG.
const LOGO_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==", "base64");

function writeCertificate(file: string) {
  const script = [
    "$key = [Security.Cryptography.RSA]::Create(2048)",
    `$request = [Security.Cryptography.X509Certificates.CertificateRequest]::new('${SUBJECT}', $key, 'SHA256', [Security.Cryptography.RSASignaturePadding]::Pkcs1)`,
    "$certificate = $request.CreateSelfSigned([DateTimeOffset]::Now.AddDays(-1), [DateTimeOffset]::Now.AddDays(1))",
    `[IO.File]::WriteAllBytes($env:PFX, $certificate.Export('Pfx', '${PASSWORD}'))`
  ].join("; ");
  execFileSync("pwsh", ["-NoProfile", "-NonInteractive", "-Command", script], {
    windowsHide: true,
    env: {
      ...process.env,
      PFX: file
    }
  });
}

test("packs an unsigned full package and a signed sparse one", {
  skip: process.platform !== "win32",
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const scratch = mkdtempSync(path.join(tmpdir(), "winui-svelte-msix-"));
  try {
    const logo = path.join(scratch, "logo.png");
    const certificate = path.join(scratch, "throwaway.pfx");
    writeFileSync(logo, LOGO_PNG);
    writeCertificate(certificate);
    const options = {
      appDirectory: path.join(scratch, "app folder"),
      logo,
      identity: {
        name: "WinuiSvelte.PackTest",
        publisher: SUBJECT,
        version: "1.0.0.0"
      },
      displayName: "Tom & Jerry",
      publisherDisplayName: "winui-svelte",
      executableName: "app.exe",
      extensions: [
        {
          kind: ExtensionKind.PROTOCOL,
          name: "winui-pack-test"
        },
        {
          kind: ExtensionKind.FILE_TYPE,
          name: "packtest",
          fileTypes: [".packtest"]
        },
        {
          kind: ExtensionKind.SHARE_TARGET,
          fileTypes: [".png"],
          dataFormats: ["Text"]
        },
        {
          kind: ExtensionKind.COM_SERVER,
          displayName: "Server",
          arguments: "-embedding",
          classes: [{
            id: "6f1c2a8e-6a1d-4b5e-9a57-3b9a2f0c7d11",
            displayName: "Class"
          }]
        },
        {
          kind: ExtensionKind.EXPLORER_COMMAND,
          id: "6f1c2a8e-6a1d-4b5e-9a57-3b9a2f0c7d12",
          title: "Command",
          itemTypes: ["*", "Directory", "Directory\\Background", ".packtest"]
        },
        {
          kind: ExtensionKind.BACKGROUND_TASK,
          id: "6f1c2a8e-6a1d-4b5e-9a57-3b9a2f0c7d13"
        }
      ]
    };
    const unsigned = await packageApp({
      ...options,
      layout: PackageLayout.FULL,
      packagePath: path.join(scratch, "full.msix")
    });
    assert.equal(unsigned.isSigned, false);
    assert.ok(statSync(unsigned.packagePath).size > statSync(unsigned.executablePath).size / 10);

    const signed = await packageApp({
      ...options,
      runtimeExecutable: unsigned.executablePath,
      packagePath: path.join(scratch, "sparse.msix"),
      certificate: {
        path: certificate,
        password: PASSWORD
      }
    });
    assert.equal(signed.isSigned, true);
    assert.ok(statSync(signed.packagePath).size > 0);

    const refused = packageApp({
      ...options,
      packagePath: path.join(scratch, "wrong.msix"),
      certificate: {
        path: certificate,
        password: "not-the-password"
      }
    });
    await assert.rejects(refused, (error: Error) => !error.message.includes("not-the-password"));
  } finally {
    rmSync(scratch, {
      recursive: true,
      force: true
    });
  }
});
