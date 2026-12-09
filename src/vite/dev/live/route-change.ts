import { isAssetFile, isDotnetSource } from "#src/vite/dev/swap/plan/plan-swap.js";
import { coalesce } from "#src/vite/dev/swap/timing/coalesce.js";
import path from "node:path";

/** How long a burst of saved C# files waits before one build. */
export const DOTNET_DEBOUNCE_MILLISECONDS = 300;

/**
 * Sends a changed image to the window at once, gathers saved C# files into one
 * build after a short debounce, and hands every other change to `later`, the
 * shared settle window.
 */
export function changeRouter({ sendAsset, rebuild, later }: {
  readonly sendAsset: (file: string) => void;
  readonly rebuild: (files: readonly string[]) => void;
  readonly later: (file: string) => void;
}) {
  const sources = coalesce<string>({
    delay: DOTNET_DEBOUNCE_MILLISECONDS,
    flush: files => rebuild([...files])
  });
  return (file: string) => {
    const resolved = path.resolve(file);
    if (isAssetFile(file)) {
      sendAsset(resolved);
      return;
    }

    if (isDotnetSource(file)) {
      sources.add(resolved);
      return;
    }

    later(file);
  };
}
