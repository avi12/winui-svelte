/** One component written in a template: its line and column, its tag, and the fingerprints of its opening tag and of all its text. */
export type ComponentSite = readonly [line: number, column: number, tag: string, opening: string, whole: string];

// How alike two sites are. An equal opening tag outweighs any number of
// components that only share a tag name.
const Likeness = {
  NONE: 0,
  TAG: 1,
  OPENING: 1000,
  WHOLE: 1001
} as const;

/**
 * Where a component is written, as the text a record's children are found by.
 *
 * @param site - The site's line and column.
 */
export function siteKey([line, column]: readonly [line: number, column: number, ...rest: readonly string[]]) {
  return `${line}:${column}`;
}

function likeness({ before, after }: {
  readonly before: ComponentSite;
  readonly after: ComponentSite;
}) {
  const [, , beforeTag, beforeOpening, beforeWhole] = before;
  const [, , afterTag, afterOpening, afterWhole] = after;
  if (beforeTag !== afterTag) {
    return Likeness.NONE;
  }

  if (beforeOpening !== afterOpening) {
    return Likeness.TAG;
  }

  return beforeWhole === afterWhole ? Likeness.WHOLE : Likeness.OPENING;
}

// The best total likeness of the sites from each pair of positions on.
function likenessTable({ before, after }: {
  readonly before: readonly ComponentSite[];
  readonly after: readonly ComponentSite[];
}) {
  const table = Array.from({ length: before.length + 1 }, () => Array.from({ length: after.length + 1 }, () => 0));
  for (const [iFromEnd, oldSite] of before.toReversed().entries()) {
    const iBefore = before.length - 1 - iFromEnd;
    const row = table[iBefore] ?? [];
    const below = table[iBefore + 1] ?? [];
    for (const [jFromEnd, newSite] of after.toReversed().entries()) {
      const iAfter = after.length - 1 - jFromEnd;
      const alike = likeness({
        before: oldSite,
        after: newSite
      });
      const paired = alike === Likeness.NONE ? 0 : alike + (below[iAfter + 1] ?? 0);
      row[iAfter] = Math.max(paired, below[iAfter] ?? 0, row[iAfter + 1] ?? 0);
    }
  }

  return table;
}

// The pairs that keep the written order, with the greatest total likeness.
function pairInOrder({ before, after }: {
  readonly before: readonly ComponentSite[];
  readonly after: readonly ComponentSite[];
}) {
  const table = likenessTable({
    before,
    after
  });
  const pairs = new Map<ComponentSite, ComponentSite>();
  let iBefore = 0;
  let iAfter = 0;
  for (let oldSite = before[iBefore], newSite = after[iAfter]; oldSite !== undefined && newSite !== undefined; oldSite = before[iBefore], newSite = after[iAfter]) {
    const alike = likeness({
      before: oldSite,
      after: newSite
    });
    const withoutOld = table[iBefore + 1]?.[iAfter] ?? 0;
    const withoutNew = table[iBefore]?.[iAfter + 1] ?? 0;
    const paired = alike + (table[iBefore + 1]?.[iAfter + 1] ?? 0);
    // Of two components that look the same, the first keeps its place
    const isPaired = alike !== Likeness.NONE && paired >= Math.max(withoutOld, withoutNew);
    if (isPaired) {
      pairs.set(newSite, oldSite);
      iBefore += 1;
      iAfter += 1;
      continue;
    }

    const isOldGone = withoutOld >= withoutNew;
    iBefore += isOldGone ? 1 : 0;
    iAfter += isOldGone ? 0 : 1;
  }

  return pairs;
}

/**
 * Pairs the components of a template with those of the version before it: the
 * ones in the same order that are most alike, then, among those left over (a
 * component that moved), the ones with the same opening tag.
 *
 * @param options - The sites of both versions, in written order.
 * @returns The old site's place (`siteKey`) of each new site that has one.
 */
export function pairSites({ before, after }: {
  readonly before: readonly ComponentSite[];
  readonly after: readonly ComponentSite[];
}) {
  const pairs = pairInOrder({
    before,
    after
  });
  const paired = new Set(pairs.values());
  for (const least of [Likeness.WHOLE, Likeness.OPENING]) {
    for (const newSite of after) {
      const moved = pairs.has(newSite) ? undefined : before.find(oldSite => {
        const isAlike = likeness({
          before: oldSite,
          after: newSite
        }) >= least;
        return isAlike && !paired.has(oldSite);
      });
      if (moved !== undefined) {
        pairs.set(newSite, moved);
        paired.add(moved);
      }
    }
  }

  return new Map([...pairs].map(([newSite, oldSite]) => [siteKey(newSite), siteKey(oldSite)]));
}
