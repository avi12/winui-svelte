/** Something `Iterator.zip` walks: an iterable or an iterator, but not a string. */
export type ZipSource<TValue> = (Iterable<TValue> | Iterator<TValue>) & object;

/** What a source of `Iterator.zip` yields. */
export type ZipValue<TSource> = TSource extends ZipSource<infer TValue> ? TValue : never;

/** How `Iterator.zip` ends when its sources have different lengths. */
export interface ZipEvenOptions {
  /** `shortest` (the default) ends with the first source to end; `strict` throws a `TypeError` unless all end together. */
  readonly mode?: "shortest" | "strict" | undefined;
}

/** `Iterator.zip` that goes on until its last source ends. */
export interface ZipLongestOptions<TPadding> {
  readonly mode: "longest";
  /** What stands for the values of a source that has ended; `undefined` by default. */
  readonly padding?: TPadding | undefined;
}

// What the libraries of TypeScript 6 lack; the rest (Map, WeakMap, Uint8Array) is in its `lib.esnext`. These are methods
// and not properties, so that a newer library which declares them too only adds an overload.
declare global {
  interface Math {
    /** The sum of numbers, rounded once: `Math.sumPrecise([0.1, 0.2, 0.3])` is 0.6. */
    sumPrecise(items: Iterable<number>): number;
  }

  interface IteratorObject<T, TReturn, TNext> {
    /** Arrays of up to `chunkSize` values in a row. */
    chunks(chunkSize: number): IteratorObject<T[], undefined, unknown>;
    /**
     * Arrays of `windowSize` values in a row, each starting one value after the
     * last; fewer values than that give none, or one short array with `allow-partial`.
     */
    windows(windowSize: number, undersized?: "only-full" | "allow-partial"): IteratorObject<T[], undefined, unknown>;
    /** The values as one string; `null` and `undefined` read as empty. */
    join(separator?: string): string;
    /** Whether a value is among them, after the first `skippedElements`. */
    includes(searchElement: T, skippedElements?: number): boolean;
  }

  interface IteratorConstructor {
    /** The values of each iterable in turn. */
    concat<TItems extends readonly unknown[] | []>(...iterables: { readonly [Key in keyof TItems]: Iterable<TItems[Key]> & object }): IteratorObject<TItems[number], undefined, unknown>;
    /** Arrays of one value from each source. */
    zip<TSources extends readonly ZipSource<unknown>[] | []>(
      iterables: TSources,
      options?: ZipEvenOptions
    ): IteratorObject<{ -readonly [Key in keyof TSources]: ZipValue<TSources[Key]> }, undefined, unknown>;
    /** Arrays of one value from each source, however the sources themselves are given. */
    zip<TSource extends ZipSource<unknown>>(iterables: Iterable<TSource> & object, options?: ZipEvenOptions): IteratorObject<ZipValue<TSource>[], undefined, unknown>;
    /** Arrays of one value from each source, a padding in place of each that has ended. */
    zip<TSources extends readonly ZipSource<unknown>[] | [], TPadding = undefined>(
      iterables: TSources,
      options: ZipLongestOptions<Iterable<TPadding> & object>
    ): IteratorObject<{ -readonly [Key in keyof TSources]: ZipValue<TSources[Key]> | TPadding | undefined }, undefined, unknown>;
    /** Objects of one value from each source, under the source's key. */
    zipKeyed<TSources extends object>(
      iterables: TSources & { readonly [Key in keyof TSources]: ZipSource<unknown> | undefined },
      options?: ZipEvenOptions
    ): IteratorObject<{ -readonly [Key in keyof TSources]: ZipValue<TSources[Key]> }, undefined, unknown>;
    /** Objects of one value from each source, a padding in place of each that has ended. */
    zipKeyed<TSources extends object, TPadding extends object = object>(
      iterables: TSources & { readonly [Key in keyof TSources]: ZipSource<unknown> | undefined },
      options: ZipLongestOptions<TPadding>
    ): IteratorObject<{ -readonly [Key in keyof TSources]: ZipValue<TSources[Key]> | TPadding[Key & keyof TPadding] | undefined }, undefined, unknown>;
  }
}
