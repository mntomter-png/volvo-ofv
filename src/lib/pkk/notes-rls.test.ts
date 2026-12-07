import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { roleCanAccess } from "@/lib/auth/role-config";

const migrationPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../supabase/migrations/20261207090552_pkk_notes_role_rls.sql",
);

describe("PKK notes RLS", () => {
  const sql = readFileSync(migrationPath, "utf8");

  it("replaces owner-only policies with pkk/leder/super", () => {
    assert.match(sql, /drop policy if exists "Users can view their own PKK notes"/);
    assert.match(sql, /jwt_app_role\(\)\) in \('pkk', 'leder', 'super'\)/);
    assert.match(sql, /PKK roles read own notes/);
    assert.match(sql, /PKK roles insert own notes/);
    assert.match(sql, /PKK roles update own notes/);
    assert.match(sql, /PKK roles delete own notes/);
    assert.match(sql, /with check/);
  });

  it("matches ROLE_PAGES for pkk", () => {
    assert.equal(roleCanAccess("pkk", "pkk"), true);
    assert.equal(roleCanAccess("leder", "pkk"), true);
    assert.equal(roleCanAccess("super", "pkk"), true);
    assert.equal(roleCanAccess("salg", "pkk"), false);
    assert.equal(roleCanAccess("service", "pkk"), false);
  });
});
