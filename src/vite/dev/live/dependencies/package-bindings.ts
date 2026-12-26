import { installedRootOf, manifestAt, namedFolderAbove, OWN_PACKAGE_ROOT, ownPackageName } from "./package-identity.ts";
import path from "node:path";

/**
 * The package's bindings, and its import sites of them (its own, and the
 * generated components'), which Node must load itself. Told by the package's
 * name and the path inside it, so they are known in every copy: the one that
 * runs, a linked checkout, and the one an install put in its place.
 */
const BUNDLED_BINDINGS = "dist/bindings/";
// Without an extension: from source they are .ts, from the published package .js
const BINDINGS_SITES = ["src/winui", "dist/winui", "src/components/generated/bindings", "dist/components/generated/bindings"];
const queryOrHash = /[?#].*$/u;
const scriptExtension = /\.[cm]?[jt]s$/u;

function isBindingOf({ file, root }: {
  file: string;
  root: string;
}) {
  const relative = path.relative(root, file).replaceAll("\\", "/");
  return relative.startsWith(BUNDLED_BINDINGS) || BINDINGS_SITES.includes(relative.replace(scriptExtension, ""));
}

// The nearest folder of a file outside `node_modules` that is this package's; the path is looked at first, since this
// is asked of every module
function checkoutOf(file: string) {
  const plain = file.replaceAll("\\", "/");
  const isCandidate = [BUNDLED_BINDINGS, ...BINDINGS_SITES].some(site => plain.includes(`/${site}`));
  const root = isCandidate ? namedFolderAbove(path.dirname(file)) : null;
  const isPackage = root !== null && manifestAt(root)?.name === ownPackageName();
  return isPackage ? root : null;
}

// By its folder's name, since an install may have removed the package since
function installOf(root: string) {
  const isPackage = root.replaceAll("\\", "/").endsWith(`/node_modules/${ownPackageName()}`);
  return isPackage ? root : null;
}

/** Whether `file` is a class of the bindings themselves, in any copy of the package, and no import site of them. */
export function isBindingClass(file: string) {
  return file.replaceAll("\\", "/").includes(`/${BUNDLED_BINDINGS}`) && isPackageBinding(file);
}

/** Whether `file` is one of the package's bindings or an import site of them, in any copy of the package. */
export function isPackageBinding(file: string) {
  const plain = file.replace(queryOrHash, "");
  const isOwn = isBindingOf({
    file: plain,
    root: OWN_PACKAGE_ROOT
  });
  if (isOwn) {
    return true;
  }

  const installedRoot = installedRootOf(plain);
  const root = installedRoot === null ? checkoutOf(plain) : installOf(installedRoot);
  return root !== null && isBindingOf({
    file: plain,
    root
  });
}
