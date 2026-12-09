import { uuidOf } from "#src/devices/bluetooth/bluetooth.js";
import type { BluetoothCandidate } from "#src/web-apis/bluetooth-usb/bluetooth-backend.js";
import type { BluetoothLeScanFilter, RequestDeviceOptions } from "#src/web-apis/bluetooth-usb/bluetooth/context.js";
import { canonicalUuid, FULL_MASK } from "#src/web-apis/bluetooth-usb/bluetooth/uuids.js";
import { bytesOfBufferSource } from "#src/web-apis/files/buffer-source.js";

function hasPrefix({ bytes, prefix, mask }: {
  bytes: Uint8Array;
  prefix: Uint8Array;
  mask: Uint8Array;
}) {
  const isShort = bytes.length < prefix.length;
  if (isShort) {
    return false;
  }

  for (const [i, expected] of prefix.entries()) {
    const maskBits = mask[i] ?? FULL_MASK;
    const isDifferent = ((bytes[i] ?? 0) & maskBits) !== (expected & maskBits);
    if (isDifferent) {
      return false;
    }
  }

  return true;
}

/**
 * Whether a device satisfies a request filter.
 *
 */
export function matchesFilter({ candidate, filter }: {
  candidate: BluetoothCandidate;
  filter: BluetoothLeScanFilter;
}) {
  const { advertisement, name } = candidate;
  const { services, name: exactName, namePrefix, manufacturerData } = filter;
  const isNameKept = exactName === undefined || name === exactName;
  const isPrefixKept = namePrefix === undefined || name.startsWith(namePrefix);
  const isServiceKept = services === undefined
    || services.every(service => advertisement.serviceUuids.includes(uuidOf(canonicalUuid(service))));
  const isDataKept = manufacturerData === undefined
    || manufacturerData.some(wanted => advertisement.manufacturerData.some(
      section => section.companyId === wanted.companyIdentifier && hasPrefix({
        bytes: section.data,
        prefix: wanted.dataPrefix === undefined ? new Uint8Array() : bytesOfBufferSource(wanted.dataPrefix),
        mask: wanted.mask === undefined ? new Uint8Array() : bytesOfBufferSource(wanted.mask)
      })
    ));
  return isNameKept && isPrefixKept && isServiceKept && isDataKept;
}

function validateFilter(filter: BluetoothLeScanFilter) {
  const { services, name, namePrefix, manufacturerData } = filter;
  const isEmpty = [services, name, namePrefix, manufacturerData].every(part => part === undefined);
  const isEmptyList = services?.length === 0 || manufacturerData?.length === 0;
  const isEmptyPrefix = namePrefix === "";
  const isInvalid = isEmpty || isEmptyList || isEmptyPrefix;
  if (isInvalid) {
    throw new TypeError("Failed to execute 'requestDevice' on 'Bluetooth': a filter must name services, a name, a name prefix or manufacturer data");
  }

  for (const service of services ?? []) {
    canonicalUuid(service);
  }
}

/**
 * Throws for request options the specification refuses.
 *
 */
export function validateRequest(options: RequestDeviceOptions) {
  const { filters } = options;
  const isAcceptingAll = options.acceptAllDevices === true;
  const hasFilters = filters !== undefined;
  const isConflict = hasFilters && isAcceptingAll;
  if (isConflict) {
    throw new TypeError("Failed to execute 'requestDevice' on 'Bluetooth': filters and acceptAllDevices cannot both be set");
  }

  const isUndecided = !hasFilters && !isAcceptingAll;
  const isEmptyList = filters?.length === 0;
  const isInvalid = isUndecided || isEmptyList;
  if (isInvalid) {
    throw new TypeError("Failed to execute 'requestDevice' on 'Bluetooth': either filters or acceptAllDevices must be given");
  }

  for (const filter of [...filters ?? [], ...options.exclusionFilters ?? []]) {
    validateFilter(filter);
  }

  for (const service of options.optionalServices ?? []) {
    canonicalUuid(service);
  }
}
