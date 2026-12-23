/**
 * How the support table tries a CSS feature: a declaration or two for `.x`
 * (`width: 1px`), or a whole style sheet, with the markup it needs when the
 * plain one (a stack panel with a few elements in it) does not do.
 */
export interface Sample {
  readonly css: string;
  /** The component's markup, for a feature that is about surroundings. */
  readonly markup?: string;
}

/** Feature keys as `web-features` writes them (`css.types.calc`), each with what tries it. */
export type Samples = ReadonlyMap<string, Sample>;

const RULE = /[{]|^@/u;

/** A sample whose `css` is a declaration for `.x`, or a sheet when it has a block or an at-rule. */
export function sample({ css, ...rest }: Sample) {
  const isSheet = RULE.test(css);
  return {
    ...rest,
    css: isSheet ? css : `.x { ${css}; }`
  } satisfies Sample;
}
