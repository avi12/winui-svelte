import { BODY, serveRanges, settled, withDownloads } from "#src/downloads/chrome-downloads/test-support/fixtures.js";
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";

test("search filters and orders, erase removes, show reveals", async () => {
  await withDownloads({
    handler: serveRanges,
    async run({ url, folder, downloads, revealed }) {
      const ids: number[] = [];
      for (const filename of ["a.txt", "b.bin", "c.bin"]) {
        const id = await downloads.download({
          url,
          filename
        });
        await settled({
          downloads,
          id
        });
        ids.push(id);
      }

      const bins = await downloads.search({
        query: ["-a.txt"],
        orderBy: ["-startTime"]
      });
      assert.deepEqual(bins.map(item => path.basename(item.filename)).toSorted(), ["b.bin", "c.bin"]);
      assert.equal((await downloads.search({ query: ["-b.bin", "-c.bin"] })).length, 1);
      assert.equal((await downloads.search({ filenameRegex: "a\\.txt$" })).length, 1);
      assert.equal((await downloads.search({ limit: 2 })).length, 2);
      assert.equal((await downloads.search({ totalBytesGreater: BODY.length })).length, 0);
      assert.equal((await downloads.search({ state: "complete" })).length, 3);

      const [first = 0, ...others] = ids;
      await downloads.show(first);
      await downloads.showDefaultFolder();
      assert.deepEqual(revealed, [path.join(folder, "a.txt"), folder]);

      await downloads.removeFile(first);
      assert.equal((await downloads.search({ id: first }))[0]?.exists, false);

      const erased: number[] = [];
      downloads.onErased.addListener(id => erased.push(id));
      assert.deepEqual(await downloads.erase({ query: ["-a.txt"] }), others);
      assert.deepEqual(erased, others);
      assert.equal((await downloads.search({})).length, 1);
    }
  });
});
