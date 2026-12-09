import type { MessageResources } from "#src/i18n/i18n.svelte.js";
import { ResourceManager } from "#winui/microsoft/windows/application-model/resources/ResourceManager";
import { existsSync } from "node:fs";
import path from "node:path";

// Strings of an MRT Core `.pri` file. MRT picks the candidate for a language
// itself, by Windows' matching rules.

const DEFAULT_RESOURCE_MAP = "Resources";
const LANGUAGE_QUALIFIER = "Language";

function openPri({ file, resourceMap }: {
  file: string;
  resourceMap: string;
}) {
  const absolute = path.resolve(file);
  if (!existsSync(absolute)) {
    throw new Error(`No resource file at ${absolute}`);
  }

  const manager = new ResourceManager(absolute);
  return {
    map: manager.mainResourceMap.tryGetSubtree(resourceMap),
    context: manager.createResourceContext()
  };
}

function readString({ pri, locale, key }: {
  pri: ReturnType<typeof openPri>;
  locale: string;
  key: string;
}) {
  pri.context.qualifierValues?.insert(LANGUAGE_QUALIFIER, locale);
  // A `.resw` name `Title.Text` is the path `Title/Text`
  return pri.map?.tryGetValueWithContext(key.replaceAll(".", "/"), pri.context)?.valueAsString;
}

/**
 * The strings of a `.pri` file, for the `resources` option of `createI18n`.
 *
 * @param options - The `file` (built by `makepri`), and the `resourceMap`
 *     inside it: the name of the `.resw` files, `Resources` by default.
 * @returns The lookup.
 * @throws {Error} When the file does not exist or is not a resource file.
 */
export function priResources({ file, resourceMap = DEFAULT_RESOURCE_MAP }: {
  file: string;
  resourceMap?: string;
}) {
  const pri = openPri({
    file,
    resourceMap
  });
  return (({ locale, key }) => readString({
    pri,
    locale,
    key
  })) satisfies MessageResources;
}
