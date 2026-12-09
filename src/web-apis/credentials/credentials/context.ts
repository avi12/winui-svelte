import type {
  AccountChooser,
  AuthenticatorContext,
  CredentialsBackend
} from "#src/web-apis/credentials/credentials-authenticator.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";

export const DEFAULT_ORIGIN = "https://localhost";

/**
 * What Windows adds to the standard options of `navigator.credentials.create`
 * and `get`. Optional, and a browser ignores it.
 */
export interface CredentialsExtras {
  /** For a `publicKey` request: ask Windows Hello to verify the user first, showing this message. */
  readonly userVerificationMessage?: string;
}

/** What `installCredentials` takes. */
export interface CredentialsInstallOptions {
  /** The origin the page claims: the relying party id derives from it, and password entries are kept under it. `https://localhost` by default. */
  readonly origin?: string;

  /** The window Windows Hello's prompts belong to: a handle, or a function giving it; the foreground one by default. */
  readonly windowHandle?: bigint | (() => bigint);

  /** Asks the user which account to use when there are several; the first is used when none is given. */
  readonly chooseAccount?: AccountChooser;

  /** Stands in for Windows (the vault and Windows Hello); the tests give one. */
  readonly backend?: CredentialsBackend;
}

interface InstalledCredentials {
  readonly backend: CredentialsBackend;
  readonly authenticator: AuthenticatorContext;
  isSilentAccessPrevented: boolean;
}

export let installed: InstalledCredentials | undefined;

/** Replaces this module's `installed`. */
export function setInstalled(value: InstalledCredentials | undefined) {
  installed = value;
}

/**
 * The installed credentials state; throws before the install.
 *
 */
export function requireInstalled() {
  if (!installed) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: "Credentials are not installed: call installCredentials() first"
    });
  }

  return installed;
}
