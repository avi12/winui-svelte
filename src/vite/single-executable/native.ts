import { guidBytes } from "#src/win32/guid-bytes.js";
import { addressOf, bind, bindDll, I32, NO_ADDRESS, numberOf, POINTER, POINTER_BYTES, pointerOf, U32, wideMemory } from "#src/win32/win32-calls.js";
import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import { DynWin32, DynWin32Unsafe } from "@microsoft/dynwinrt/win32/unsafe";
import type { DynWin32Value } from "@microsoft/dynwinrt/win32/unsafe";

// The two Win32 services an executable is made with: the check of an
// Authenticode signature (wintrust.h) and the resource editor (winbase.h).

// WINTRUST_ACTION_GENERIC_VERIFY_V2: the policy for a signed program.
const VERIFY_POLICY = "00aac56b-cd44-11d0-8cc2-00c04fc295ee";

// WINTRUST_FILE_INFO, 64-bit layout.
const FILE_INFO_BYTES = 32;
const OFFSET_FILE_PATH = 8;

// WINTRUST_DATA, 64-bit layout.
const TRUST_DATA_BYTES = 88;
const OFFSET_UI_CHOICE = 24;
const OFFSET_UNION_CHOICE = 32;
const OFFSET_FILE_INFO = 40;
const OFFSET_PROVIDER_FLAGS = 72;
const NO_UI = 2;
const FILE_CHOICE = 1;
const NO_REVOCATION_CHECK = 0x10;

/** The types of the resources this package writes (winuser.h). */
export const ResourceType = {
  RAW_DATA: 10n,
  MANIFEST: 24n
} as const;

/** One resource to write into an executable. */
export interface Resource {
  readonly type: (typeof ResourceType)[keyof typeof ResourceType];
  /** Text, or a number as `MAKEINTRESOURCE` gives it. */
  readonly name: string | bigint;
  readonly language: number;
  readonly data: Buffer;
}

function memoryOf(bytes: Buffer) {
  const memory = DynComRawMemory.allocate(bytes.length, POINTER_BYTES);
  memory.writeBytes(0, bytes);
  return memory;
}

function fileInfoOf(filePath: DynComRawMemory) {
  const bytes = Buffer.alloc(FILE_INFO_BYTES);
  bytes.writeUInt32LE(FILE_INFO_BYTES);
  bytes.writeBigUInt64LE(filePath.pointer().address, OFFSET_FILE_PATH);
  return memoryOf(bytes);
}

function trustDataOf(fileInfo: DynComRawMemory) {
  const bytes = Buffer.alloc(TRUST_DATA_BYTES);
  bytes.writeUInt32LE(TRUST_DATA_BYTES);
  bytes.writeUInt32LE(NO_UI, OFFSET_UI_CHOICE);
  bytes.writeUInt32LE(FILE_CHOICE, OFFSET_UNION_CHOICE);
  bytes.writeBigUInt64LE(fileInfo.pointer().address, OFFSET_FILE_INFO);
  bytes.writeUInt32LE(NO_REVOCATION_CHECK, OFFSET_PROVIDER_FLAGS);
  return memoryOf(bytes);
}

/**
 * Checks the Authenticode signature inside a file. Whether its certificate was
 * revoked is not asked, which would take the network.
 *
 * @param file - The file's full path.
 * @returns 0 for a valid signature of a trusted publisher, else the HRESULT that says why not.
 */
export function signatureStatus(file: string) {
  const { verify } = bindDll({
    dll: "wintrust.dll",
    functions: {
      verify: ["WinVerifyTrust", [POINTER, POINTER, POINTER], I32]
    }
  });
  const policy = memoryOf(guidBytes(VERIFY_POLICY));
  const filePath = wideMemory(file);
  const fileInfo = fileInfoOf(filePath);
  const trustData = trustDataOf(fileInfo);
  try {
    return verify(null, policy, trustData);
  } finally {
    for (const memory of [trustData, fileInfo, filePath, policy]) {
      memory.release();
    }
  }
}

function callResourceEditor({ entryPoint, parameters, values, returnType }: {
  readonly entryPoint: string;
  readonly parameters: string[];
  readonly values: DynWin32Value[];
  readonly returnType: string;
}) {
  const { returnValue, lastError } = bind({
    dll: "kernel32.dll",
    entryPoint,
    parameters,
    returnType,
    shouldCaptureLastError: true
  }).invoke(values);
  const isFailed = (returnType === POINTER ? addressOf(returnValue) : BigInt(numberOf(returnValue))) === NO_ADDRESS;
  if (isFailed) {
    throw new Error(`${entryPoint} failed with the Windows error ${lastError ?? 0}`);
  }

  return returnValue;
}

function identifierOf(name: string | bigint) {
  return typeof name === "string" ? DynWin32.wideString(name) : DynWin32Unsafe.pointer(name);
}

/**
 * Adds resources to an executable, each in the place of one with the same
 * type, name and language.
 *
 * @param options - The executable's full path and the resources.
 * @throws {Error} When Windows refuses, such as for a file that is running.
 */
export function writeResources({ file, resources }: {
  readonly file: string;
  readonly resources: readonly Resource[];
}) {
  const isUnchanged = resources.length === 0;
  if (isUnchanged) {
    return;
  }

  const update = callResourceEditor({
    entryPoint: "BeginUpdateResourceW",
    parameters: [POINTER, I32],
    values: [DynWin32.wideString(file), DynWin32.i32(0)],
    returnType: POINTER
  });
  const handle = DynWin32Unsafe.pointer(addressOf(update));
  for (const { type, name, language, data } of resources) {
    const memory = memoryOf(data);
    try {
      callResourceEditor({
        entryPoint: "UpdateResourceW",
        parameters: [POINTER, POINTER, POINTER, U32, POINTER, U32],
        values: [
          handle,
          DynWin32Unsafe.pointer(type),
          identifierOf(name),
          DynWin32.u32(language),
          pointerOf(memory),
          DynWin32.u32(data.length)
        ],
        returnType: I32
      });
    } finally {
      memory.release();
    }
  }

  callResourceEditor({
    entryPoint: "EndUpdateResourceW",
    parameters: [POINTER, I32],
    values: [handle, DynWin32.i32(0)],
    returnType: I32
  });
}
