import { pairSites } from "#src/dev/component-swap/site-map.js";
import { componentSites } from "#src/vite/plugins/component-sites.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// Each component of the new template, and the one of the old template it is.
function pairsOf({ before, after }: { before: string; after: string }) {
  const [oldSites, newSites] = [componentSites(before), componentSites(after)];
  const pairs = pairSites({
    before: oldSites,
    after: newSites
  });
  return newSites.map(([line, column]) => {
    const oldPlace = pairs.get(`${line}:${column}`);
    const iOld = oldSites.findIndex(site => `${site[0]}:${site[1]}` === oldPlace);
    return iOld === -1 ? "new" : iOld;
  });
}

const CASES = [
  ["unchanged", "<Aa/>\n<Bb/>", "<Aa/>\n<Bb/>", [0, 1]],
  ["one inserted", "<Aa x=\"1\"/>\n<Bb/>", "<Aa x=\"2\"/>\n<Aa x=\"1\"/>\n<Bb/>", ["new", 0, 1]],
  ["one deleted", "<Aa/>\n<Bb/>\n<Cc/>", "<Aa/>\n<Cc/>", [0, 2]],
  ["two reordered", "<Aa x=\"1\"/><Aa x=\"2\"/>", "<Aa x=\"2\"/><Aa x=\"1\"/>", [1, 0]],
  ["one wrapped in another", "<Aa/>\n<Bb/>", "<Aa/>\n<Panel><Bb/></Panel>", [0, "new", 1]],
  ["one replaced by another component", "<Aa/>\n<Bb/>", "<Aa/>\n<Cc/>", [0, "new"]],
  ["a changed prop", "<Aa x=\"1\"/>\n<Bb/>", "<Aa x=\"2\"/>\n<Bb/>", [0, 1]],
  ["one added before another with the same tag and other content", "<Aa><Bb/></Aa>", "<Aa><Cc/></Aa><Aa><Bb/></Aa>", ["new", "new", 0, 1]],
  ["two of the same, one taken away", "<Aa/>\n<Aa/>", "<Aa/>", [0]]
] as const;

for (const [name, before, after, expected] of CASES) {
  test(`${name}: each component is paired with the one it was`, () => {
    assert.deepEqual(
      pairsOf({
      before,
      after
    }), expected
    );
  });
}
