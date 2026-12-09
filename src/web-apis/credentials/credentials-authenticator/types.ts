import { z } from "zod";

/** What asking Windows to check the user came back with. */
export const UserVerificationResult = {
  VERIFIED: "verified",
  CANCELED: "canceled",
  UNAVAILABLE: "unavailable",
  BUSY: "busy",
  RETRIES_EXHAUSTED: "retries-exhausted"
} as const;

/** One of the values of `UserVerificationResult`. */
export type UserVerificationResult = (typeof UserVerificationResult)[keyof typeof UserVerificationResult];

/** A secret store keyed by resource and user name: the Windows PasswordVault, or a fake. */
export interface CredentialVault {
  /** Adds an entry, replacing one with the same resource and user name. */
  add(entry: {
    readonly resource: string;
    readonly userName: string;
    readonly password: string;
  }): void;

  /** The entries of a resource, passwords included; none when the resource is unknown. */
  list(resource: string): readonly {
    readonly userName: string;
    readonly password: string;
  }[];

  remove(entry: {
    readonly resource: string;
    readonly userName: string;
  }): void;
}

/** Keys that live in the platform's hardware or Windows Hello: `KeyCredentialManager`, or a fake. */
export interface PlatformKeyStore {
  /** Whether Windows Hello is set up and can make keys. */
  isAvailable(): Promise<boolean>;

  /** Makes an RSA key and returns its DER `SubjectPublicKeyInfo`; rejects with a `DOMException` on cancel. */
  createKey(options: { readonly name: string }): Promise<Uint8Array>;

  /** Signs with RSASSA-PKCS1-v1_5 and SHA-256; rejects with a `DOMException` when the user cancels. */
  sign(options: {
    readonly name: string;
    readonly data: Uint8Array;
  }): Promise<Uint8Array>;
  deleteKey(name: string): Promise<void>;

  /** Asks Windows to check the user (a Hello prompt) showing the message. */
  verifyUser(message: string): Promise<UserVerificationResult>;
}

/** Everything the credentials need from Windows. */
export interface CredentialsBackend {
  readonly vault: CredentialVault;
  readonly keys: PlatformKeyStore;
}

/** One account the user can pick among. */
export interface AccountChoice {
  readonly id: string;
  readonly name: string;
  readonly displayName: string;
}

/** Shows an account chooser; resolves to the chosen `id`, or nothing when the user cancels. */
export type AccountChooser = (accounts: readonly AccountChoice[]) => Promise<string | undefined>;

export const passkeySchema = z.object({
  keyName: z.string(),
  userHandle: z.string(),
  userName: z.string(),
  displayName: z.string(),
  counter: z.number()
});

type Passkey = z.infer<typeof passkeySchema>;

/**
 * A stored passkey with the vault resource that holds it.
 *
 */
export interface PasskeyEntry extends Passkey {
  readonly credentialId: string;
}

/** What the authenticator runs against: Windows, the page's origin and the chooser. */
export interface AuthenticatorContext {
  readonly backend: CredentialsBackend;
  readonly origin: string;
  readonly chooseAccount: AccountChooser | undefined;
}
