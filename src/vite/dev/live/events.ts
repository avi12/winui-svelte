import { LIVE_EVENT } from "./protocol.generated.ts";

/** What the dev server and the window thread say to each other beyond Vite's own protocol. */
export const LiveEvent = {
  ...LIVE_EVENT,
  /** A runner tells the server how a change ended, and waits for its decision (`dependencies/install-messages.ts`). */
  INSTALL_RESULT: "winui:install-result",
  /** The server tells the runners whether every thread took the change, so each keeps it or takes it back. */
  INSTALL_FINISH: "winui:install-finish",
  /** The server tells the runners a `.pri` file was rebuilt, so each reader of it opens the new file. */
  RESOURCE: "winui:resource"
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
