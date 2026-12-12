/**
 * The enums whose members are completed in code: `FluentGlyph.Save`, `SystemFont.SegoeUI`.
 */
export const MemberEnum = {
  FLUENT_GLYPH: "FluentGlyph",
  SYSTEM_FONT: "SystemFont"
} as const;

export type MemberEnumName = (typeof MemberEnum)[keyof typeof MemberEnum];

// `FluentGlyph.Sa` and `FluentGlyph["Sa`, `SystemFont.Seg`: the cursor is in the name of an enum member
const MEMBER_CONTEXT = /\b(FluentGlyph|SystemFont)\s*(?:\.\s*|\[\s*["'`])[\w$]*$/u;

/**
 * The enum whose member is being typed at the end of the text before the cursor, if any.
 * @example
 * memberEnumOf("glyph={FluentGlyph.Sa"); // "FluentGlyph"
 * memberEnumOf("glyph={Other.Sa"); // undefined
 * memberEnumOf('SystemFont["Seg'); // "SystemFont"
 */
export function memberEnumOf(linePrefix: string) {
  const name = MEMBER_CONTEXT.exec(linePrefix)?.[1];
  const isGlyph = name === MemberEnum.FLUENT_GLYPH;
  const isFont = name === MemberEnum.SYSTEM_FONT;
  if (isGlyph) {
    return MemberEnum.FLUENT_GLYPH;
  }

  return isFont ? MemberEnum.SYSTEM_FONT : undefined;
}
