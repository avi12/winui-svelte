import { bytesBuiltIns } from "./bytes/uint8-array.ts";
import { collectionBuiltIns } from "./collections.ts";
import { concatBuiltIn } from "./iterators/concat.ts";
import { consumingBuiltIns } from "./iterators/consuming.ts";
import { groupingBuiltIns } from "./iterators/grouping.ts";
import { zipBuiltIns } from "./iterators/zip.ts";
import { sumBuiltIn } from "./sum-precise.ts";

/** Every built-in this package can install, in the order of the specification's chapters. */
export function builtIns() {
  return [
    ...collectionBuiltIns(),
    concatBuiltIn(),
    ...zipBuiltIns(),
    ...groupingBuiltIns(),
    ...consumingBuiltIns(),
    sumBuiltIn(),
    ...bytesBuiltIns()
  ];
}
