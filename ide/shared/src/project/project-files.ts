/** The picture file extensions an `<Image source>` is offered from, lower case, without the dot. */
export const PICTURE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "svg", "ico"] as const;

/** The folders a scan of the project skips: dependencies, builds and tool state. */
export const SKIPPED_FOLDERS: ReadonlySet<string> = new Set(["node_modules", "dist", "build", ".git", ".svelte-kit", ".idea", ".verify", ".winapp"]);

/** The most picture files a completion lists. */
export const MOST_PICTURE_FILES = 500;

/** The fonts a FontIcon is drawn in, icon fonts first, then WinUI's default text font. */
export const ICON_FONTS = ["Segoe Fluent Icons", "Segoe MDL2 Assets", "Segoe UI Symbol", "Symbol", "Segoe UI Variable"] as const;

/** Whether a file name is a picture. */
export function isPictureFile(name: string) {
  const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return PICTURE_EXTENSIONS.some(each => each === extension);
}

/** The glob of picture files, for an editor API that finds files by pattern. */
export function pictureGlob() {
  return `**/*.{${PICTURE_EXTENSIONS.join(",")}}`;
}

/** The glob of the skipped folders, for an editor API that excludes by pattern. */
export function skippedGlob() {
  return `**/{${[...SKIPPED_FOLDERS].join(",")}}/**`;
}
