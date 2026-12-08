import { deleteCredential, resolveRelyingParty } from "#src/web-apis/credentials/credentials-authenticator.js";
import { requireInstalled } from "#src/web-apis/credentials/credentials/context.js";

const PASSWORD_TYPE = "password";

const PUBLIC_KEY_TYPE = "public-key";

const PLATFORM_ATTACHMENT = "platform";

const INTERNAL_TRANSPORT = "internal";

/** The base of every credential: an `id` and a `type`. */
export class Credential {
  readonly id: string;
  readonly type: string;

  /** Made by `navigator.credentials` and the subclasses. */
  constructor(id: string, type: string) {
    this.id = id;
    this.type = type;
  }

  get [Symbol.toStringTag]() {
    return "Credential";
  }
}

/** The data `new PasswordCredential` takes. */
export interface PasswordCredentialData {
  readonly id: string;
  readonly password: string;
  readonly name?: string;
  readonly iconURL?: string;
}

/** A user name and password, kept in the Windows PasswordVault by `navigator.credentials.store`. */
export class PasswordCredential extends Credential {
  readonly name: string;
  readonly iconURL: string;
  readonly password: string;

  constructor(data: PasswordCredentialData) {
    const isValid = typeof data.id === "string" && typeof data.password === "string";
    if (!isValid) {
      throw new TypeError("PasswordCredential needs a string id and a string password");
    }

    super(data.id, PASSWORD_TYPE);
    this.name = data.name ?? "";
    this.iconURL = data.iconURL ?? "";
    this.password = data.password;
  }

  override get [Symbol.toStringTag]() {
    return "PasswordCredential";
  }
}

/** The base of the responses of a public key credential. */
export class AuthenticatorResponse {
  readonly clientDataJSON: ArrayBuffer;

  constructor(clientDataJson: ArrayBuffer) {
    this.clientDataJSON = clientDataJson;
  }

  get [Symbol.toStringTag]() {
    return "AuthenticatorResponse";
  }
}

/** The response to `create({ publicKey })`. */
export class AuthenticatorAttestationResponse extends AuthenticatorResponse {
  readonly attestationObject: ArrayBuffer;
  private readonly authenticatorData: ArrayBuffer;
  private readonly publicKey: ArrayBuffer;
  private readonly publicKeyAlgorithm: number;

  constructor(init: {
    clientDataJson: ArrayBuffer;
    attestationObject: ArrayBuffer;
    authenticatorData: ArrayBuffer;
    publicKey: ArrayBuffer;
    publicKeyAlgorithm: number;
  }) {
    super(init.clientDataJson);
    this.attestationObject = init.attestationObject;
    this.authenticatorData = init.authenticatorData;
    this.publicKey = init.publicKey;
    this.publicKeyAlgorithm = init.publicKeyAlgorithm;
  }

  getTransports() {
    return [INTERNAL_TRANSPORT];
  }

  getAuthenticatorData() {
    return this.authenticatorData;
  }

  /** The DER `SubjectPublicKeyInfo` of the new key. */
  getPublicKey() {
    return this.publicKey;
  }

  getPublicKeyAlgorithm() {
    return this.publicKeyAlgorithm;
  }

  override get [Symbol.toStringTag]() {
    return "AuthenticatorAttestationResponse";
  }
}

/** The response to `get({ publicKey })`. */
export class AuthenticatorAssertionResponse extends AuthenticatorResponse {
  readonly authenticatorData: ArrayBuffer;
  readonly signature: ArrayBuffer;
  readonly userHandle: ArrayBuffer | null;

  constructor(init: {
    clientDataJson: ArrayBuffer;
    authenticatorData: ArrayBuffer;
    signature: ArrayBuffer;
    userHandle: ArrayBuffer | null;
  }) {
    super(init.clientDataJson);
    this.authenticatorData = init.authenticatorData;
    this.signature = init.signature;
    this.userHandle = init.userHandle;
  }

  override get [Symbol.toStringTag]() {
    return "AuthenticatorAssertionResponse";
  }
}

/** A WebAuthn credential: a Windows Hello key, shaped as the spec has it. */
export class PublicKeyCredential extends Credential {
  readonly rawId: ArrayBuffer;
  readonly response: AuthenticatorResponse;
  readonly authenticatorAttachment = PLATFORM_ATTACHMENT;

  constructor(init: {
    rawId: ArrayBuffer;
    id: string;
    response: AuthenticatorResponse;
  }) {
    super(init.id, PUBLIC_KEY_TYPE);
    this.rawId = init.rawId;
    this.response = init.response;
  }

  /** Whether Windows Hello is set up, so that a platform credential can be made. */
  static async isUserVerifyingPlatformAuthenticatorAvailable() {
    return requireInstalled().backend.keys.isAvailable();
  }

  static async isConditionalMediationAvailable() {
    return false;
  }

  /**
   * Windows only: asks Windows Hello to check the user, showing the message.
   *
   * @param message - What the prompt says.
   * @returns How the check ended.
   */
  static async verifyUser(message: string) {
    return requireInstalled().backend.keys.verifyUser(message);
  }

  /**
   * Windows only: forgets a credential and deletes its Windows Hello key.
   *
   * @param options - The credential's id (base64url) and the relying party id it was made for (the host by default).
   * @returns Whether it existed.
   */
  static async deleteCredential({ id, rpId }: {
    id: string;
    rpId?: string;
  }) {
    const { authenticator } = requireInstalled();
    return deleteCredential({
      context: authenticator,
      relyingParty: resolveRelyingParty({
        origin: authenticator.origin,
        requested: rpId
      }),
      credentialId: id
    });
  }

  getClientExtensionResults() {
    return {};
  }

  override get [Symbol.toStringTag]() {
    return "PublicKeyCredential";
  }
}
