import type { Plugin } from "vite";

const PLUGIN_NAME = "winui-svelte:hashbangs";
const HASHBANG = "#!";
const COMMENT = "//";

/**
 * A module that starts with a hashbang (`#!/usr/bin/env node`) with a comment
 * in its place, as long, so no position moves; null when it has none.
 */
export function withHashbangAsComment(code: string) {
  return code.startsWith(HASHBANG) ? `${COMMENT}${code.slice(HASHBANG.length)}` : null;
}

/**
 * The plugin that does it, for what is served and what is bundled: only the
 * very first line of a file may be a hashbang, and the other plugins put lines
 * before it.
 */
export function hashbangs() {
  return {
    name: PLUGIN_NAME,
    transform(code) {
      const commented = withHashbangAsComment(code);
      return commented === null ? null : {
        code: commented,
        map: null
      };
    }
  } satisfies Plugin;
}
