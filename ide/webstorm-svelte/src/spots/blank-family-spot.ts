import { SpotKind } from "winui-svelte-ide/previews/spots.ts";

const STYLE_BLOCK = /<style\b[^>]*>([\s\S]*?)<\/style>/giu;
const BLANK_FAMILY = /(?<![\w-])font-family\s*:(\s*)(?=[;}]|$)/giu;

/**
 * The place a font family is about to be typed: the caret in the blank after `font-family:` in a rule of a `<style>`
 * block, where there is no value yet for a scan to find. It is empty and sits at the caret.
 */
export function blankFamilySpot({ text, offset }: { text: string; offset: number }) {
  const isAtBlank = [...text.matchAll(STYLE_BLOCK)].some(block => {
    const content = block[1] ?? "";
    const contentStart = block.index + block[0].indexOf(content);
    return [...content.matchAll(BLANK_FAMILY)].some(blank => {
      const blankStart = contentStart + blank.index + blank[0].length - (blank[1] ?? "").length;
      return blankStart <= offset && offset <= blankStart + (blank[1] ?? "").length;
    });
  });
  return isAtBlank
    ? {
        kind: SpotKind.FONT,
        start: offset,
        end: offset,
        text: ""
      }
    : undefined;
}
