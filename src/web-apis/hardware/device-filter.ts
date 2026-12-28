/**
 * Whether a device matches a filter: every filter field that is given must equal the device's.
 *
 * @param options - The device, the filter, and which filter field is compared with which device field.
 * @returns True when no given field differs.
 */
export function matchesFields<Info, Filter>({ info, filter, fields }: {
  info: Info;
  filter: Filter;
  fields: readonly (readonly [keyof Filter, keyof Info])[];
}) {
  return fields.every(([filterKey, infoKey]) => {
    const wanted = filter[filterKey];
    return wanted === undefined || info[infoKey] === wanted;
  });
}

/**
 * Rejects a filter that gives a field without the one it depends on.
 *
 * @param options - The filter, each `[field, needed field]` pair, and the message of the `TypeError`.
 * @throws {TypeError} When a field is given and the one it needs is not.
 */
export function requireDependencies<Filter>({ filter, dependencies, message }: {
  filter: Filter;
  dependencies: readonly (readonly [keyof Filter, keyof Filter])[];
  message: string;
}) {
  const isInvalid = dependencies.some(([field, needed]) => filter[field] !== undefined && filter[needed] === undefined);
  if (isInvalid) {
    throw new TypeError(message);
  }
}
