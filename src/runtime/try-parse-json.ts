/**
 * Parses JSON text, or gives `undefined` when it is empty or malformed.
 *
 * @param text - The text.
 * @returns The parsed value.
 */
export function tryParseJson(text: string | undefined) {
  if (!text) {
    return undefined;
  }

  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return undefined;
  }
}
