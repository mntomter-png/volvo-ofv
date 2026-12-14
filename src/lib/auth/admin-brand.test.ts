import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { parseBrandId } from "@/lib/brand/config";

const authDir = path.dirname(fileURLToPath(import.meta.url));

function readAuth(rel: string): string {
  return readFileSync(path.join(authDir, rel), "utf8");
}

describe("admin brand handling", () => {
  it("does not invent volvo for empty merkevare", () => {
    assert.equal(parseBrandId(""), null);
    assert.equal(parseBrandId(null), null);
    assert.equal(parseBrandId(undefined), null);
  });

  it("lists users with parseBrandId, not the volvo default", () => {
    const src = readAuth("queries.ts");
    assert.match(src, /parseBrandId\(user\.app_metadata\?\.brand\)/);
    assert.doesNotMatch(src, /resolveBrandId\(user\.app_metadata\?\.brand\)/);
  });

  it("role updates do not stamp volvo onto missing merkevare", () => {
    const src = readAuth("admin-actions.ts");
    assert.match(src, /parseBrandId\(existing\.user\.app_metadata\?\.brand\)/);
    assert.doesNotMatch(
      src,
      /resolveBrandId\(existing\.user\.app_metadata\?\.brand\)/,
    );
    assert.doesNotMatch(src, /DEFAULT_BRAND_ID/);
    assert.match(src, /brand \? \{ role, brand \} : \{ role \}/);
  });
});
