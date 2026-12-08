import {
  base64urlOf,
  bytesOfSource,
  type CborValue,
  concatenate,
  encodeCbor,
  parseRsaPublicKey,
  sha256Of
} from "#src/web-apis/credentials/credentials-codec.js";

export const COSE_RS256 = -257;

const COSE_KEY_TYPE = 1;

const COSE_ALGORITHM = 3;

const COSE_RSA_MODULUS = -1;

const COSE_RSA_EXPONENT = -2;

const COSE_KEY_TYPE_RSA = 3;

export const FLAG_USER_PRESENT = 0x01;

export const FLAG_USER_VERIFIED = 0x04;

export const FLAG_ATTESTED = 0x40;

const AAGUID_BYTES = 16;

export const CREDENTIAL_ID_BYTES = 32;

const COUNTER_BYTES = 4;

const LENGTH_BYTES = 2;

/**
 * The client data JSON a ceremony signs.
 *
 */
export function clientDataOf({ type, challenge, origin }: {
  type: string;
  challenge: BufferSource;
  origin: string;
}) {
  const json = JSON.stringify({
    type,
    challenge: base64urlOf(bytesOfSource(challenge)),
    origin,
    crossOrigin: false
  });
  return new Uint8Array(Buffer.from(json, "utf8"));
}

/**
 * The SHA-256 of the relying party id.
 *
 */
export function relyingPartyHash(relyingParty: string) {
  return sha256Of(new Uint8Array(Buffer.from(relyingParty, "utf8")));
}

/**
 * The signature counter as big-endian bytes.
 *
 */
export function counterBytes(counter: number) {
  const bytes = Buffer.alloc(COUNTER_BYTES);
  bytes.writeUInt32BE(counter);
  return new Uint8Array(bytes);
}

function coseKeyOf(spki: Uint8Array) {
  const key = parseRsaPublicKey(spki);
  const entries: [CborValue, CborValue][] = [
    [COSE_KEY_TYPE, COSE_KEY_TYPE_RSA],
    [COSE_ALGORITHM, COSE_RS256],
    [COSE_RSA_MODULUS, key.modulus],
    [COSE_RSA_EXPONENT, key.exponent]
  ];
  return encodeCbor(new Map(entries));
}

/**
 * The attested credential data of a new passkey.
 *
 */
export function attestedDataOf({ credentialId, spki }: {
  credentialId: Uint8Array;
  spki: Uint8Array;
}) {
  const length = Buffer.alloc(LENGTH_BYTES);
  length.writeUInt16BE(credentialId.length);
  return concatenate([new Uint8Array(AAGUID_BYTES), new Uint8Array(length), credentialId, coseKeyOf(spki)]);
}
