import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const appRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../app/(app)/admin",
);

function readAdmin(rel: string): string {
  return readFileSync(path.join(appRoot, rel), "utf8");
}

describe("admin MFA routing", () => {
  it("keeps /admin/sikkerhet outside the MFA route group", () => {
    assert.equal(existsSync(path.join(appRoot, "sikkerhet/page.tsx")), true);
    assert.equal(
      existsSync(path.join(appRoot, "(mfa)/sikkerhet/page.tsx")),
      false,
    );
    assert.match(readAdmin("sikkerhet/page.tsx"), /MfaRequiredBanner/);
  });

  it("places brukeradministrasjon behind a layout that does not read x-pathname", () => {
    assert.equal(
      existsSync(path.join(appRoot, "(mfa)/brukere/page.tsx")),
      true,
    );
    assert.equal(existsSync(path.join(appRoot, "brukere/page.tsx")), false);

    const mfaLayout = readAdmin("(mfa)/layout.tsx");
    assert.match(mfaLayout, /userHasVerifiedMfa/);
    assert.match(mfaLayout, /\/admin\/sikkerhet/);
    assert.doesNotMatch(mfaLayout, /headers\(\)/);

    const parentLayout = readAdmin("layout.tsx");
    assert.match(parentLayout, /requirePageAccess\("admin"\)/);
    assert.doesNotMatch(parentLayout, /headers\(\)/);
    assert.doesNotMatch(parentLayout, /userHasVerifiedMfa/);
  });
});
