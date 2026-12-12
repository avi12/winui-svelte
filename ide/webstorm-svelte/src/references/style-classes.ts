const STYLE_BLOCK = /<style\b[^>]*>([\s\S]*?)<\/style>/giu;
const CLASS_SELECTOR = /\.(-?[_a-zA-Z][\w-]*)/gu;

export interface StyleClass {
  name: string;
  start: number;
  end: number;
}

/** Every class a `<style>` block of the file writes a selector for, with where its name is (after the dot), in text order. */
export function styleClasses(text: string) {
  return [...text.matchAll(STYLE_BLOCK)].flatMap(block => {
    const content = block[1] ?? "";
    const contentStart = block.index + block[0].indexOf(content);
    return [...content.matchAll(CLASS_SELECTOR)].map(selector => {
      const name = selector[1] ?? "";
      const start = contentStart + selector.index + 1;
      return {
        name,
        start,
        end: start + name.length
      } satisfies StyleClass;
    });
  });
}
