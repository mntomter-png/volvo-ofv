import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const middlewareSrc = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../../middleware.ts"),
  "utf8",
);

describe("middleware matcher", () => {
  it("always matches /admin even when prefetch headers are present", () => {
    const adminIdx = middlewareSrc.indexOf('source: "/admin/:path*"');
    assert.ok(adminIdx >= 0);
    const adminBlock = middlewareSrc.slice(adminIdx, adminIdx + 120);
    assert.doesNotMatch(adminBlock, /next-router-prefetch/);
  });
});
