import { linkToHost } from "#src/dev/host-link.js";

/** Opens the link on this process's stdin, and stops it when `isStopping`; exits by itself only then. */
export function main({ isStopping }: { readonly isStopping: boolean }) {
  const hostLink = linkToHost("stdio");
  process.send?.("ready");
  process.once("message", () => {
    if (isStopping) {
      hostLink.stop();
    }
  });
}
