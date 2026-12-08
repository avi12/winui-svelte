import { getAssertion, makeCredential } from "./credentials-authenticator.ts";
import { arrayBufferOf, base64urlOf } from "./credentials-codec.ts";
import { windowsCredentialsBackend } from "./credentials-windows.ts";
import {
  AuthenticatorAssertionResponse,
  AuthenticatorAttestationResponse,
  AuthenticatorResponse,
  Credential,
  PasswordCredential,
  type PasswordCredentialData,
  PublicKeyCredential
} from "#src/web-apis/credentials/credentials/classes.js";
import {
  type CredentialsExtras,
  type CredentialsInstallOptions,
  DEFAULT_ORIGIN,
  installed,
  requireInstalled,
  setInstalled
} from "#src/web-apis/credentials/credentials/context.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { defineNavigatorProperty, defineProperty } from "#src/web-apis/install.js";

export type { CredentialsExtras, CredentialsInstallOptions } from "#src/web-apis/credentials/credentials/context.js";
export type { PasswordCredentialData } from "#src/web-apis/credentials/credentials/classes.js";
export {
  AuthenticatorAssertionResponse,
  AuthenticatorAttestationResponse,
  AuthenticatorResponse,
  Credential,
  PasswordCredential,
  PublicKeyCredential,
} from "#src/web-apis/credentials/credentials/classes.js";

const CONDITIONAL_MEDIATION = "conditional";

const SILENT_MEDIATION = "silent";

declare global {
  // The extras join the standard options wherever this module is imported.

  interface CredentialCreationOptions extends CredentialsExtras {
    password?: PasswordCredentialData | PasswordCredential;
  }
  interface CredentialRequestOptions extends CredentialsExtras {
    password?: boolean;
  }
}

async function getPasswordCredential(mediation: CredentialMediationRequirement | undefined) {
  const known = requireInstalled();
  const { backend, authenticator } = known;
  const accounts = backend.vault.list(authenticator.origin);
  const isSilent = mediation === SILENT_MEDIATION;
  const isRefused = isSilent && (known.isSilentAccessPrevented || accounts.length !== 1);
  const [first] = accounts;
  const isEmpty = first === undefined;
  if (isRefused) {
    return null;
  }

  if (isEmpty) {
    return null;
  }

  const { chooseAccount } = authenticator;
  const isAsking = accounts.length > 1 && chooseAccount !== undefined;
  const chosenName = isAsking ? await chooseAccount(
    accounts.map(account => ({
      id: account.userName,
      name: account.userName,
      displayName: account.userName
    }))
  ) : first.userName;
  const chosen = accounts.find(account => account.userName === chosenName);
  const isUnchosen = chosen === undefined;
  if (isUnchosen) {
    return null;
  }

  known.isSilentAccessPrevented = false;
  return new PasswordCredential({
    id: chosen.userName,
    password: chosen.password
  });
}

async function getPublicKeyCredential({ publicKey, verification }: {
  publicKey: PublicKeyCredentialRequestOptions;
  verification: string | undefined;
}) {
  const { authenticator } = requireInstalled();
  const assertion = await getAssertion({
    context: authenticator,
    options: publicKey,
    verification
  });
  return new PublicKeyCredential({
    id: base64urlOf(assertion.credentialId),
    rawId: arrayBufferOf(assertion.credentialId),
    response: new AuthenticatorAssertionResponse({
      clientDataJson: arrayBufferOf(assertion.clientDataJson),
      authenticatorData: arrayBufferOf(assertion.authenticatorData),
      signature: arrayBufferOf(assertion.signature),
      userHandle: arrayBufferOf(assertion.userHandle)
    })
  });
}

/** The `navigator.credentials` object. */
export class CredentialsContainer {
  /**
   * Reads a stored password, or signs in with a Windows Hello credential when
   * `publicKey` is given.
   *
   * @param options - The standard options (`password`, `publicKey`, `mediation`, `signal`) and the extras.
   * @returns The credential, or null when there is none to give.
   * @throws {DOMException} `NotAllowedError`, `NotSupportedError`, `SecurityError` or the signal's reason.
   */
  async get(options: CredentialRequestOptions = {}) {
    options.signal?.throwIfAborted();
    const isConditional = options.mediation === CONDITIONAL_MEDIATION;
    if (isConditional) {
      throw domException({
        name: DomErrorName.NOT_SUPPORTED,
        message: "Conditional mediation is not available"
      });
    }

    if (options.publicKey) {
      const credential = await getPublicKeyCredential({
        publicKey: options.publicKey,
        verification: options.userVerificationMessage
      });
      options.signal?.throwIfAborted();
      return credential;
    }

    if (options.password) {
      return getPasswordCredential(options.mediation);
    }

    return null;
  }

  /**
   * Keeps a password credential in the Windows PasswordVault, under the origin.
   *
   * @param credential - A `PasswordCredential`.
   * @returns Nothing, once it is kept.
   * @throws {DOMException} `NotSupportedError` for a public key credential.
   * @throws {TypeError} For anything that is not a credential.
   */
  async store(credential: Credential) {
    const known = requireInstalled();
    const isPublicKey = credential instanceof PublicKeyCredential;
    if (isPublicKey) {
      throw domException({
        name: DomErrorName.NOT_SUPPORTED,
        message: "A public key credential is stored by creating it"
      });
    }

    if (!(credential instanceof PasswordCredential)) {
      throw new TypeError("store() needs a PasswordCredential");
    }

    known.backend.vault.add({
      resource: known.authenticator.origin,
      userName: credential.id,
      password: credential.password
    });
  }

  /**
   * Makes a credential: a `PasswordCredential` from `password`, or a Windows
   * Hello credential from `publicKey`.
   *
   * @param options - The standard options (`password`, `publicKey`, `signal`) and the extras.
   * @returns The new credential.
   * @throws {DOMException} `NotAllowedError`, `NotSupportedError`, `InvalidStateError`, `SecurityError`, `AbortError`.
   */
  async create(options: CredentialCreationOptions = {}) {
    options.signal?.throwIfAborted();

    if (options.publicKey) {
      const { authenticator } = requireInstalled();
      const made = await makeCredential({
        context: authenticator,
        options: options.publicKey,
        verification: options.userVerificationMessage
      });
      options.signal?.throwIfAborted();
      return new PublicKeyCredential({
        id: base64urlOf(made.credentialId),
        rawId: arrayBufferOf(made.credentialId),
        response: new AuthenticatorAttestationResponse({
          clientDataJson: arrayBufferOf(made.clientDataJson),
          attestationObject: arrayBufferOf(made.attestationObject),
          authenticatorData: arrayBufferOf(made.authenticatorData),
          publicKey: arrayBufferOf(made.publicKey),
          publicKeyAlgorithm: made.publicKeyAlgorithm
        })
      });
    }

    if (options.password) {
      const data = options.password;
      const isCredential = data instanceof PasswordCredential;
      return isCredential ? data : new PasswordCredential(data);
    }

    throw domException({
      name: DomErrorName.NOT_SUPPORTED,
      message: "Only password and publicKey credentials can be created"
    });
  }

  /** The next silent `get` returns nothing until the user has been asked again. */
  async preventSilentAccess() {
    requireInstalled().isSilentAccessPrevented = true;
  }

  get [Symbol.toStringTag]() {
    return "CredentialsContainer";
  }
}

const globalClasses = [
  ["Credential", Credential],
  ["PasswordCredential", PasswordCredential],
  ["PublicKeyCredential", PublicKeyCredential],
  ["CredentialsContainer", CredentialsContainer],
  ["AuthenticatorResponse", AuthenticatorResponse],
  ["AuthenticatorAttestationResponse", AuthenticatorAttestationResponse],
  ["AuthenticatorAssertionResponse", AuthenticatorAssertionResponse]
] as const;

/**
 * Defines `navigator.credentials` and the credential classes
 * (`PasswordCredential` over the Windows PasswordVault, `PublicKeyCredential`
 * over Windows Hello). Nothing is defined until this is called.
 *
 * WebAuthn covers platform credentials with RS256 keys, `none` attestation,
 * user verification always, and discoverable credentials; roaming
 * authenticators, extensions and conditional mediation are not available.
 * `FederatedCredential` is not defined.
 *
 * @param options - The origin, window and test stand-ins.
 * @returns The function that takes it away again.
 */
export function installCredentials(options: CredentialsInstallOptions = {}) {
  const previous = installed;
  const backend = options.backend ?? windowsCredentialsBackend({ windowHandle: options.windowHandle });
  setInstalled({
    backend,
    authenticator: {
      backend,
      origin: options.origin ?? DEFAULT_ORIGIN,
      chooseAccount: options.chooseAccount
    },
    isSilentAccessPrevented: false
  });
  const uninstalls = [
    defineNavigatorProperty({
      name: "credentials",
      value: new CredentialsContainer()
    }),
    ...globalClasses.map(([name, value]) => defineProperty({
      name,
      value
    }))
  ];
  return () => {
    for (const uninstall of uninstalls.reverse()) {
      uninstall();
    }

    setInstalled(previous);
  };
}
