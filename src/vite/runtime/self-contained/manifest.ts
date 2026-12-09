// A self-contained app has no framework package to register the runtime's WinRT
// classes, so its executable's side-by-side manifest declares them
// (registration-free WinRT), as `WindowsAppSDKSelfContained` does for an MSBuild
// project. The list is read from the runtime package's own AppxManifest.

const ExtensionKind = {
  IN_PROCESS_SERVER: "InProcessServer",
  PROXY_STUB: "ProxyStub"
} as const;

const serverPattern = new RegExp(`<${ExtensionKind.IN_PROCESS_SERVER}>(.*?)</${ExtensionKind.IN_PROCESS_SERVER}>`, "gsu");
const proxyPattern = new RegExp(`<${ExtensionKind.PROXY_STUB} ClassId="([^"]+)">(.*?)</${ExtensionKind.PROXY_STUB}>`, "gsu");
const pathPattern = /<Path>([^<]+)<\/Path>/u;
const classPattern = /<ActivatableClass ActivatableClassId="([^"]+)" ThreadingModel="([^"]+)"/gu;
const interfacePattern = /<Interface Name="([^"]+)" InterfaceId="([^"]+)"/gu;

function fileOf(block: string) {
  const name = pathPattern.exec(block)?.[1];
  const isMissing = name === undefined;
  if (isMissing) {
    throw new Error("an extension of the runtime's AppxManifest names no Path");
  }

  return name;
}

function serverElements(block: string) {
  return Array.from(block.matchAll(classPattern), ([, name, threading]) =>
    `<activatableClass name="${name}" threadingModel="${threading}" xmlns="urn:schemas-microsoft-com:winrt.v1"/>`);
}

function proxyElements({ classId, block }: {
  classId: string;
  block: string;
}) {
  const interfaces = Array.from(block.matchAll(interfacePattern), ([, name, interfaceId]) =>
    `<comInterfaceExternalProxyStub name="${name}" iid="{${interfaceId}}" proxyStubClsid32="{${classId}}"/>`);
  return {
    stub: `<comClass clsid="{${classId}}" threadingModel="Both"/>`,
    interfaces
  };
}

/**
 * The side-by-side manifest that registers a runtime's classes for one executable.
 *
 * @param appxManifest - The runtime package's `AppxManifest.xml`.
 * @returns The manifest to merge into the executable's.
 * @throws {Error} when the runtime declares no class.
 */
export function activationManifest(appxManifest: string) {
  const files = new Map<string, string[]>();
  function declare({ file, elements }: {
    file: string;
    elements: string[];
  }) {
    files.set(file, [...files.get(file) ?? [], ...elements]);
  }

  for (const [, block = ""] of appxManifest.matchAll(serverPattern)) {
    declare({
      file: fileOf(block),
      elements: serverElements(block)
    });
  }

  const isEmpty = files.size === 0;
  if (isEmpty) {
    throw new Error("the runtime's AppxManifest declares no activatable class");
  }

  const externals: string[] = [];
  for (const [, classId = "", block = ""] of appxManifest.matchAll(proxyPattern)) {
    const { stub, interfaces } = proxyElements({
      classId,
      block
    });
    declare({
      file: fileOf(block),
      elements: [stub]
    });
    externals.push(...interfaces);
  }

  return [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`,
    `<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">`,
    ...Array.from(files, ([file, elements]) => `<file name="${file}">${elements.join("")}</file>`),
    ...externals,
    `</assembly>`
  ].join("\n");
}
