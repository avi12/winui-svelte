import { INVALID_FILENAMES, SANITIZE_CASES, SUGGESTED_CASES, VALID_FILENAMES } from "./filename-rules.cases.ts";
import { filenameSegments, sanitizeFilename, suggestedFilename } from "#src/downloads/transfer/filename-rules.js";
import assert from "node:assert/strict";
import { test } from "node:test";

test("the mirrored download file name rules pass every shared case", () => {
  for (const [suggested, expected] of SANITIZE_CASES) {
    assert.equal(sanitizeFilename(suggested), expected, JSON.stringify(suggested));
  }

  for (const [filename, segments] of VALID_FILENAMES) {
    assert.deepEqual(filenameSegments(filename), segments, JSON.stringify(filename));
  }

  for (const filename of INVALID_FILENAMES) {
    assert.equal(filenameSegments(filename), undefined, JSON.stringify(filename));
  }

  for (const [url, disposition, expected] of SUGGESTED_CASES) {
    assert.equal(
      suggestedFilename({
      url,
      disposition
    }), expected, url
    );
  }
});
