import type { Mounted } from "#src/renderer/host/mount.svelte.js";
import { Grid } from "#src/winui.js";

/**
 * A grid around a mounted component's root, which puts a new root (a hot
 * update's) in the old one's place: a window's own content is not a place a
 * swap can find the old root's parent in.
 */
export function holderOf<Props>(mounted: Mounted<Props>) {
  const holder = new Grid();
  holder.children.append(mounted.root);
  mounted.onRootChange(root => {
    holder.children.clear();
    holder.children.append(root);
  });
  return holder;
}
