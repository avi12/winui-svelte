import { roInitialize } from "@microsoft/dynwinrt";
import { DataKind } from "#src/data-transfer/package/accept.js";
import type { NativeFile } from "#src/data-transfer/package/native-file.js";
import type { PackageSource } from "#src/data-transfer/package/package-io.js";
import { sourceOf } from "#src/data-transfer/package/winrt-package.js";
import { call } from "#src/renderer/host/values/reflect.js";
import { hasPackageIdentity } from "#src/window/bootstrap/package-identity.js";
import { AppInstance } from "#winui/microsoft/windows/app-lifecycle/AppInstance";
import { ExtendedActivationKind } from "#winui/microsoft/windows/app-lifecycle/ExtendedActivationKind";
import { ShareTargetActivatedEventArgs } from "#winui/windows/application-model/activation/ShareTargetActivatedEventArgs";

// What `projectAs` calls on the class: `data` is a bare WinRT object.
const PROJECT_DATA = "_fromNativeBorrowed";

/** What is used of a `ShareOperation`; the tests give a fake. */
export interface ShareOperationSource {
  readonly title: string;
  readonly data: Pick<PackageSource, "has" | "readText" | "readUri" | "readFiles">;
  reportStarted(): void;
  reportDataRetrieved(): void;
  reportCompleted(): void;
  reportError(message: string): void;
}

/**
 * What another app shared to this one, in the shape of the Web Share Target:
 * `title`, `text`, `url` and `files`. A member the sender left out is absent.
 */
export interface SharedData {
  readonly title?: string;
  readonly text?: string;
  readonly url?: string;
  readonly files: readonly NativeFile[];

  /** Tells Windows the share worked, which lets it close the share sheet. Call it once. */
  reportCompleted(): void;

  /** Tells Windows the share failed; it shows the message to the user. */
  reportError(message: string): void;
}

function readOwnOperation() {
  if (!hasPackageIdentity()) {
    return undefined;
  }

  roInitialize();
  const { kind, data } = AppInstance.getCurrent().getActivatedEventArgs();
  const isShare = kind === ExtendedActivationKind.ShareTarget && data !== null;
  if (!isShare) {
    return undefined;
  }

  // The generated class makes its wrapper from a bare object in a static the types do not show.
  const projected = call(ShareTargetActivatedEventArgs, PROJECT_DATA, data);
  const isArguments = projected instanceof ShareTargetActivatedEventArgs;
  if (!isArguments) {
    return undefined;
  }

  const operation = projected.shareOperation;
  const view = operation.data;
  return {
    title: view.properties.title,
    data: sourceOf(view),
    reportStarted: () => operation.reportStarted(),
    reportDataRetrieved: () => operation.reportDataRetrieved(),
    reportCompleted: () => operation.reportCompleted(),
    reportError: message => operation.reportError(message)
  } satisfies ShareOperationSource;
}

async function contentOf({ title, data }: ShareOperationSource) {
  const [text, url, files] = await Promise.all([
    data.has(DataKind.text) ? data.readText() : undefined,
    data.has(DataKind.uri) ? data.readUri() : undefined,
    data.has(DataKind.file) ? data.readFiles() : []
  ]);
  return {
    ...title === "" ? {} : { title },
    ...text === undefined ? {} : { text },
    ...url === undefined ? {} : { url },
    files
  };
}

/**
 * Reads what this process was started to receive as a share target (declare
 * the `share-target` extension in the package's manifest). Call it before
 * `startActivation`: Windows starts a new process for each share, which a
 * single instance claim would end before it read anything.
 *
 * @param options - Where the share operation comes from; the process's own
 *   activation when omitted.
 * @returns The shared data, or `undefined` when this was not a share.
 * @throws When the data cannot be read; Windows is told the share failed.
 */
export async function shareTargetActivation({ read = readOwnOperation }: {
  read?: () => ShareOperationSource | undefined;
} = {}) {
  const operation = read();
  if (!operation) {
    return undefined;
  }

  operation.reportStarted();
  try {
    const content = await contentOf(operation);
    operation.reportDataRetrieved();
    return {
      ...content,
      reportCompleted: () => operation.reportCompleted(),
      reportError: message => operation.reportError(message)
    } satisfies SharedData;
  } catch (error) {
    operation.reportError(error instanceof Error ? error.message : String(error));
    throw error;
  }
}
