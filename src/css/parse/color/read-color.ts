import { FUNCTION, functionColor, plainColor } from "./functions/color-functions.ts";
import { mixed } from "./functions/color-mix.ts";
import { contrastColor } from "./functions/contrast-color.ts";
import type { Color } from "./spaces/color-spaces.ts";

/** What a color inside another one is read with. */
export interface Resolver {
  color(token: string): Color | null;
}

const RESOLVER: Resolver = {
  color: readColor
};

/**
 * The color a token names, before it is mapped into sRGB: every form of CSS
 * Color 4 and 5 that needs nothing from the page (`oklch()`, `color()`,
 * `color-mix()`, `contrast-color()`, relative colors and the plain ones).
 * Null when it is none of them.
 */
export function readColor(token: string) {
  const plain = plainColor(token);
  const isPlain = plain !== null;
  if (isPlain) {
    return plain;
  }

  const match = FUNCTION.exec(token.trim());
  const name = match?.[1]?.toLowerCase() ?? "";
  const body = match?.[2] ?? "";
  const isMix = name === "color-mix";
  if (isMix) {
    return mixed({
      body,
      resolver: RESOLVER
    });
  }

  const isContrast = name === "contrast-color";
  if (isContrast) {
    const against = RESOLVER.color(body);
    return against === null ? null : contrastColor(against);
  }

  return functionColor({
    name,
    body,
    resolver: RESOLVER
  });
}
