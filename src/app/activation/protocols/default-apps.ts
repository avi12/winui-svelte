import { commandLineOf } from "#src/app/activation/arguments/command.js";
import type { RegistryBackend } from "./registry.ts";
import { addFileTypes, isOwned, OWNED, OWNER_VALUE, removeFileTypes, writeClass } from "./registration.ts";
import type { RegistrationContext } from "./registration.ts";
import { normalizeExtension, normalizeScheme, requireIdentifier } from "./scheme.ts";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";

// What lists an app under Settings, Apps, Default apps without a package: a
// Capabilities key that maps each extension and scheme to a ProgID, named in
// HKCU\Software\RegisteredApplications. Windows keeps the choice itself for
// the user.

const CLASSES = "Software\\Classes";
const REGISTERED_APPLICATIONS = "Software\\RegisteredApplications";

function applicationKey(id: string) {
  return `Software\\${requireIdentifier(id)}`;
}

function capabilitiesKey(id: string) {
  return `${applicationKey(id)}\\Capabilities`;
}

function schemeProgId({ id, scheme }: {
  id: string;
  scheme: string;
}) {
  return `${id}.url.${scheme}`;
}

function requireOurs({ registry, id }: {
  registry: RegistryBackend;
  id: string;
}) {
  const key = applicationKey(id);
  const entry = registry.readString({
    key: REGISTERED_APPLICATIONS,
    name: id
  });
  const isForeignKey = registry.hasKey(key) && !isOwned({
    registry,
    key
  });
  const isForeignEntry = entry !== undefined && entry !== capabilitiesKey(id);
  if (isForeignKey || isForeignEntry) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: `'${id}' is already registered by another program`
    });
  }
}

/**
 * Writes the app's capabilities: a ProgID per extension and scheme, the
 * Capabilities key and its entry in RegisteredApplications.
 *
 * @param options - The app, what it can open and the registry and command.
 * @throws {DOMException} `SecurityError` for a reserved scheme or an
 *   executable extension; `InvalidStateError` when another program owns the name.
 */
export function addDefaultAppCandidate({ id, name, description, extensions = [], schemes = [], registry, command }: RegistrationContext & {
  id: string;
  name: string;
  description: string;
  extensions?: readonly string[];
  schemes?: readonly string[];
}) {
  const types = extensions.map(normalizeExtension);
  const links = schemes.map(normalizeScheme);
  requireOurs({
    registry,
    id
  });
  addFileTypes({
    id,
    extensions: types,
    registry,
    command
  });

  const commandLine = commandLineOf({
    command,
    hasPlaceholder: true
  });
  for (const scheme of links) {
    const key = `${CLASSES}\\${schemeProgId({
      id,
      scheme
    })}`;
    writeClass({
      registry,
      key,
      description: `URL:${name}`,
      commandLine
    });
    registry.setString({
      key,
      name: "URL Protocol",
      value: ""
    });
  }

  const capabilities = capabilitiesKey(id);
  registry.setString({
    key: applicationKey(id),
    name: OWNER_VALUE,
    value: OWNED
  });
  registry.setString({
    key: capabilities,
    name: "ApplicationName",
    value: name
  });
  registry.setString({
    key: capabilities,
    name: "ApplicationDescription",
    value: description
  });
  for (const extension of types) {
    registry.setString({
      key: `${capabilities}\\FileAssociations`,
      name: extension,
      value: `${id}${extension}`
    });
  }

  for (const scheme of links) {
    registry.setString({
      key: `${capabilities}\\URLAssociations`,
      name: scheme,
      value: schemeProgId({
        id,
        scheme
      })
    });
  }

  registry.setString({
    key: REGISTERED_APPLICATIONS,
    name: id,
    value: capabilities
  });
}

/**
 * Takes away what `addDefaultAppCandidate` wrote, and only that.
 *
 * @param options - The same app, extensions, schemes and the registry.
 * @returns True when a registration was removed.
 */
export function removeDefaultAppCandidate({ id, extensions = [], schemes = [], registry }: Pick<RegistrationContext, "registry"> & {
  id: string;
  extensions?: readonly string[];
  schemes?: readonly string[];
}) {
  const key = applicationKey(id);
  const isRemovable = isOwned({
    registry,
    key
  });
  if (!isRemovable) {
    return false;
  }

  removeFileTypes({
    id,
    extensions,
    registry
  });
  for (const scheme of schemes) {
    const progId = `${CLASSES}\\${schemeProgId({
      id,
      scheme: normalizeScheme(scheme)
    })}`;
    const isOurClass = isOwned({
      registry,
      key: progId
    });
    if (isOurClass) {
      registry.deleteTree(progId);
    }
  }

  registry.deleteValue({
    key: REGISTERED_APPLICATIONS,
    name: id
  });
  registry.deleteTree(key);
  return true;
}
