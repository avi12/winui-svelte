/**
 * A module's Map of what it can work out again: an answer kept by the text it
 * was read from. A hot swap of the package empties it, since the new code may
 * keep its answers in another form (`src/vite/hot-swap/derived-values.ts`).
 */
export class DerivedMap<Key, Value> extends Map<Key, Value> {
  // fallow-ignore-next-line unused-class-member
  readonly isDerived = true;
}
