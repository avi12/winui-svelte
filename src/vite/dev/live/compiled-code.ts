import { withoutStateKeeping } from "#src/vite/plugins/component-state/marks.js";

/** How two copies of a module's compiled code compare: a build, a server and one started later write the same code differently. */
const timestamps = /[?&]t=(\d+)/gu;
// A source map comment ends a line, or follows a statement a transform added a map to
const sourceMap = /(?:\n|(?<=;))\/\/# source(?:MappingURL|URL)=.*$/gmu;

/** A module's code without its source map, the times its imports were changed at and the state keeping a dev run adds. */
export function bareCode(code: string) {
  return withoutStateKeeping(code).replaceAll(timestamps, "").replaceAll(sourceMap, "");
}

// When the newest of a module's imports changed; 0 for one with none changed since the server started.
function newestImport(code: string) {
  let newest = 0;
  for (const [, time] of code.matchAll(timestamps)) {
    newest = Math.max(newest, Number(time));
  }

  return newest;
}

/** Whether `code` is what `held` was compiled to, with no import changed since. */
export function isSameCode({ code, held }: {
  readonly code: string;
  readonly held: string;
}) {
  return code === held || bareCode(code) === bareCode(held) && newestImport(code) <= newestImport(held);
}
