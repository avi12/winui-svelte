// The header fields of a 64-bit Windows executable (PE32+, winnt.h) that a copy
// of node.exe needs changed. Every function writes into the buffer it is given.

const DOS_SIGNATURE = 0x5A_4D;
const PE_SIGNATURE = 0x45_50;
const PE32_PLUS = 0x2_0B;
const PE_HEADER_POINTER = 0x3C;
const OPTIONAL_HEADER_OFFSET = 24;
const CHECKSUM_OFFSET = 64;
const SUBSYSTEM_OFFSET = 68;
// The fifth data directory: where the Authenticode signature is and its size.
const SIGNATURE_DIRECTORY_OFFSET = 144;
const HEADER_BYTES = OPTIONAL_HEADER_OFFSET + SIGNATURE_DIRECTORY_OFFSET + 8;

/** Whether Windows gives a program a console window (the `Subsystem` field). */
export const Subsystem = {
  GUI: 2,
  CONSOLE: 3
} as const;

function optionalHeaderOf(image: Buffer) {
  const isDosImage = image.length > PE_HEADER_POINTER + 4 && image.readUInt16LE(0) === DOS_SIGNATURE;
  const header = isDosImage ? image.readUInt32LE(PE_HEADER_POINTER) : image.length;
  const isWindowsImage = image.length >= header + HEADER_BYTES && image.readUInt32LE(header) === PE_SIGNATURE;
  const isSupported = isWindowsImage && image.readUInt16LE(header + OPTIONAL_HEADER_OFFSET) === PE32_PLUS;
  if (!isSupported) {
    throw new Error("not a 64-bit Windows executable");
  }

  return header + OPTIONAL_HEADER_OFFSET;
}

/**
 * Reads the subsystem of an executable.
 *
 * @param image - The executable's bytes.
 * @returns The field, one of `Subsystem` for a program.
 * @throws {Error} When the bytes are not a 64-bit Windows executable.
 */
export function subsystemOf(image: Buffer) {
  return image.readUInt16LE(optionalHeaderOf(image) + SUBSYSTEM_OFFSET);
}

/**
 * Makes an executable a GUI program, which Windows starts with no console
 * window; the standard streams a parent process pipes still work.
 *
 * @param image - The executable's bytes, changed in place.
 * @throws {Error} When the bytes are not a 64-bit Windows executable.
 */
export function setGuiSubsystem(image: Buffer) {
  image.writeUInt16LE(Subsystem.GUI, optionalHeaderOf(image) + SUBSYSTEM_OFFSET);
}

/**
 * Takes the Authenticode signature off an executable, which any other change
 * would leave corrupted, and clears the checksum it no longer matches.
 *
 * @param image - The executable's bytes, changed in place.
 * @returns The bytes up to the signature, which a signed file ends with.
 * @throws {Error} When the bytes are not a 64-bit Windows executable.
 */
export function withoutSignature(image: Buffer) {
  const header = optionalHeaderOf(image);
  const directory = header + SIGNATURE_DIRECTORY_OFFSET;
  const start = image.readUInt32LE(directory);
  image.writeBigUInt64LE(0n, directory);
  image.writeUInt32LE(0, header + CHECKSUM_OFFSET);
  const isSigned = start !== 0;
  return isSigned ? image.subarray(0, start) : image;
}
