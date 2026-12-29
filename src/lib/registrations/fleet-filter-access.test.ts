import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { restrictFleetFilterForRole } from "@/lib/registrations/fleet-filter-access";
import {
  parseRegistrationsSearchParams,
  type RegistrationsFilters,
} from "@/lib/registrations/filters";

const srcRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

function readSrc(relativePath: string): string {
  return readFileSync(path.join(srcRoot, relativePath), "utf8");
}

function exportedFunctionBody(source: string, name: string): string {
  const start = source.indexOf(`export async function ${name}`);
  assert.notEqual(start, -1, `mangler ${name}`);
  const next = source.indexOf("\nexport ", start + 1);
  return next === -1 ? source.slice(start) : source.slice(start, next);
}

function parsed(params: Record<string, string>): RegistrationsFilters {
  return parseRegistrationsSearchParams(params);
}

describe("restrictFleetFilterForRole", () => {
  it("gir salg samme filter med ?fleet=fleet og ?fleet=region som uten fleet", () => {
    const none = parsed({ year: "2026" });
    const fleet = parsed({ year: "2026", fleet: "fleet" });
    const region = parsed({ year: "2026", fleet: "region" });

    assert.equal(fleet.fleet, "fleet");
    assert.equal(region.fleet, "region");
    assert.deepEqual(restrictFleetFilterForRole(fleet, "salg"), none);
    assert.deepEqual(restrictFleetFilterForRole(region, "salg"), none);
    assert.deepEqual(restrictFleetFilterForRole(none, "salg"), none);
  });

  it("ignorerer fleet for service, pkk og ukjent rolle", () => {
    const fleet = parsed({ fleet: "fleet" });
    const region = parsed({ fleet: "region" });
    const none = parsed({});

    for (const role of ["service", "pkk", null, undefined] as const) {
      assert.deepEqual(restrictFleetFilterForRole(fleet, role), none);
      assert.deepEqual(restrictFleetFilterForRole(region, role), none);
    }
  });

  it("beholder fleet-filteret for leder og super", () => {
    const fleet = parsed({ year: "2026", fleet: "fleet", region: "1" });
    const region = parsed({ year: "2026", fleet: "region" });
    const none = parsed({ year: "2026" });

    assert.deepEqual(restrictFleetFilterForRole(fleet, "leder"), fleet);
    assert.deepEqual(restrictFleetFilterForRole(region, "leder"), region);
    assert.deepEqual(restrictFleetFilterForRole(none, "leder"), none);
    assert.deepEqual(restrictFleetFilterForRole(fleet, "super"), fleet);
    assert.deepEqual(restrictFleetFilterForRole(region, "super"), region);
    assert.deepEqual(restrictFleetFilterForRole(none, "super"), none);
  });

  it("lar ukjente fleet-verdier være uten filter allerede ved parsing", () => {
    assert.equal(parsed({ fleet: "other" }).fleet, "all");
    assert.equal(parsed({ fleet: "FLEET" }).fleet, "all");
  });
});

describe("server paths ignore unauthorized fleet params", () => {
  it("Detaljer og eksport bruker sesjonsrollen før RPC-kall", () => {
    const queries = readSrc("lib/registrations/queries.ts");
    const page = readSrc("app/(app)/nyregistreringer/page.tsx");
    const exportRoute = readSrc("app/api/export/registrations/route.ts");
    const potentialExport = readSrc("app/api/export/potential/route.ts");
    const loyalty = readSrc("lib/registrations/buyer-loyalty-actions.ts");

    assert.match(
      exportedFunctionBody(queries, "getRegistrationsPageData"),
      /restrictFleetFilterForSession/,
    );
    assert.match(
      exportedFunctionBody(queries, "getAllRegistrationsForExport"),
      /restrictFleetFilterForSession/,
    );
    assert.match(
      exportedFunctionBody(queries, "getRegionTabData"),
      /restrictFleetFilterForSession/,
    );

    assert.match(page, /restrictFleetFilterForRole/);
    assert.match(page, /getUserRole\(user\)/);
    assert.match(exportRoute, /restrictFleetFilterForRole/);
    assert.match(exportRoute, /getUserRole\(user\)/);
    assert.match(potentialExport, /restrictFleetFilterForRole/);
    assert.match(potentialExport, /getUserRole\(user\)/);
    assert.match(loyalty, /restrictFleetFilterForRole/);
    assert.match(loyalty, /getUserRole\(user\)/);
  });
});
