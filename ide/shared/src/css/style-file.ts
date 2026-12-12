const STYLE_FILE = /\.p?css$/iu;
const OPEN = "<style>";
const CLOSE = "</style>";

/**
 * Whether a path is a plain CSS file (`.css`, `.pcss`), whose whole text is a stylesheet.
 */
export function isStyleFile(file: string) {
  return STYLE_FILE.test(file);
}

/**
 * A stylesheet as the `<style>` block of a Svelte file, so that what reads the blocks of one reads a CSS file too;
 * `shift` is how far the text moved, to take offsets back.
 */
export function asStyleBlock(sheet: string) {
  return {
    text: `${OPEN}${sheet}${CLOSE}`,
    shift: OPEN.length
  };
}
