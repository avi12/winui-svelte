import type { Surroundings } from "./conditional-at-rules.ts";
import { addFontFace, addKeyframes, addProperty } from "./definition-at-rules.ts";
import { reportError } from "./translator.ts";
import type { Translator } from "./translator.ts";
import { keywordProperty } from "#src/css/conditions/scope/style-properties.js";
import { atRuleRefusal } from "#src/css/conditions/supports/supports.js";
import type { AtRuleBlock } from "#src/css/parse/syntax/parser.js";

// The at-rules that hold no style rules: what they declare is the whole sheet's.

const UTF_8 = /^["']utf-8["']$/iu;

/** An at-rule as it stands in the sheet being translated. */
export interface WrittenAtRule extends Surroundings {
  readonly translator: Translator;
  readonly block: AtRuleBlock;
}

/** Reports an at-rule that has no WinUI meaning, with the reason. */
export function refuse({ translator, block, reason }: {
  translator: Translator;
  block: AtRuleBlock;
  reason: string;
}) {
  reportError({
    translator,
    message: `${atRuleRefusal(block.name)} (${reason})`,
    generatedAt: block.at
  });
}

/** Checks that an `@charset` says what every stylesheet is read as. */
export function checkCharset({ translator, block }: WrittenAtRule) {
  const isUtf8 = UTF_8.test(block.prelude);
  if (!isUtf8) {
    reportError({
      translator,
      message: `@charset ${block.prelude}: a stylesheet is read as UTF-8; save the file so, and leave the at-rule out`,
      generatedAt: block.at
    });
  }
}

/** Adds an `@font-face`: a family is drawn from one file, whatever weight or style each one of it says. */
export function addFamily({ translator, block }: WrittenAtRule) {
  addFontFace({
    translator,
    block
  });
  const added = translator.fontFaces.at(-1);
  const isRepeated = added !== undefined && translator.fontFaces.some(({ family, source }) => family === added.family && source !== added.source);
  if (isRepeated) {
    translator.fontFaces.pop();
    reportError({
      translator,
      message: `@font-face ${added.family} has two files, and WinUI draws a family from one: give each file the family name written in it (such as "${added.family} SemiBold") and use that name in font-family`,
      generatedAt: block.at
    });
  }
}

/** Adds an `@keyframes`: it is the sheet's own wherever it stands, so two of one name under two conditions cannot be told apart. */
export function addKeyframesOnce({ translator, block, media }: WrittenAtRule) {
  const name = block.prelude.trim();
  const isAmbiguous = media !== null && translator.keyframes.some(keyframes => keyframes.name === name);
  if (isAmbiguous) {
    reportError({
      translator,
      message: `@keyframes ${name} is declared twice, once under a condition: name the two apart, and choose with animation-name in the condition`,
      generatedAt: block.at
    });
    return;
  }

  addKeyframes({
    translator,
    block
  });
}

/** Adds an `@property`, unless style queries alone read it. */
export function addRegisteredProperty({ translator, block }: WrittenAtRule) {
  // One whose value is a word is no resource: the style queries read it from the scope
  const isResource = keywordProperty(block) === null;
  if (isResource) {
    addProperty({
      translator,
      block
    });
  }
}
