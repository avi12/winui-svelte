/** What the dev server and the window thread say to each other beyond Vite's own protocol. */
export const LiveEvent = {
  /** Every loaded module is fetched again, and what differs is swapped. */
  REVALIDATE: "winui:revalidate",
  /** A file the window may show (an image) changed on disk. */
  ASSET: "winui:asset",
  /** A C# project was rebuilt; carries the new assembly's path. */
  DOTNET: "winui:dotnet"
} as const;

/** The query a changed external module's URL carries, so Node loads it again. */
export const EXTERNAL_VERSION_QUERY = "winui";

/** The global a dev window listens on for the images made from a URI. */
export const IMAGE_MADE_HOOK: unique symbol = Symbol.for("winui-svelte:image-made");

/** The global a dev window's .NET libraries take a rebuilt assembly on. */
export const DOTNET_REBUILT_HOOK: unique symbol = Symbol.for("winui-svelte:dotnet-rebuilt");

/** One image source made from a URI, and how to read its file again. */
export interface MadeImage {
  readonly uri: string;
  reload(): void;
}
