// What `vscode-svelte dev` builds: the extension has no webviews, so only its host
import { hostOptions } from "./host-options.ts";

export const config = { host: hostOptions };
