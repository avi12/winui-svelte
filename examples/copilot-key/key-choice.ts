import type { RegistryBackend } from "winui-svelte/app/activation";

// Which app the Copilot key starts, which only the person changes, in Settings.
// https://learn.microsoft.com/windows/apps/develop/windows-integration/microsoft-copilot-key-provider

const KEY = String.raw`Software\Microsoft\Windows\Shell\BrandedKey`;
const TYPE_VALUE = "BrandedKeyChoiceType";
const APP_VALUE = "AppAumid";
// "App", or "AppEnforcedByPolicy" where an administrator chose
const APP_TYPE = "App";

/**
 * Reads what the Copilot key is set to.
 *
 * @param registry - The registry to read.
 * @returns The app's id, "Search", or nothing when it was never set.
 */
export function readKeyChoice(registry: Pick<RegistryBackend, "readString">) {
  const type = registry.readString({
    key: KEY,
    name: TYPE_VALUE
  }) ?? "";
  const isApp = type.startsWith(APP_TYPE);
  return isApp
    ? registry.readString({
      key: KEY,
      name: APP_VALUE
    }) ?? ""
    : type;
}
