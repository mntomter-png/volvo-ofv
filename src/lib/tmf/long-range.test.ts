import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildTmfLongRangeForecast,
  LONG_RANGE_GROWTH_CAP_PCT,
  LONG_RANGE_SCENARIO_SPREAD_PP,
} from "@/lib/tmf/long-range";
import { fillSegment } from "@/lib/tmf/model-test-helpers";

const DECEMBER_2026 = new Date(2026, 11, 19);

function closeTo(actual: number, expected: number, epsilon = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `expected ${expected} ± ${epsilon}, got ${actual}`,
  );
}

describe("buildTmfLongRangeForecast", () => {
  it("projects 2028–2030 from the next-year anchor with clamped historical CAGR", () => {
    const rows = [
      ...fillSegment([2023], "Construction", () => 100),
      ...fillSegment([2024], "Construction", () => 90),
      ...fillSegment([2025], "Construction", () => 81),
      ...fillSegment([2026], "Construction", () => 70),
    ];
    const forecast = buildTmfLongRangeForecast({
      rows,
      reference: DECEMBER_2026,
      anchorYear: 2027,
      anchorMarket: 1000,
      volvoSharePct: 40,
    });

    // 1200 → 972 over to år er −10 % CAGR, klippet til −6 %.
    closeTo(forecast.rawCagrPct ?? 0, -10);
    closeTo(forecast.baseGrowthPct, -LONG_RANGE_GROWTH_CAP_PCT);
    closeTo(forecast.lowGrowthPct, -LONG_RANGE_GROWTH_CAP_PCT - LONG_RANGE_SCENARIO_SPREAD_PP);
    closeTo(forecast.highGrowthPct, -LONG_RANGE_GROWTH_CAP_PCT + LONG_RANGE_SCENARIO_SPREAD_PP);
    assert.deepEqual(forecast.historyYears, [2023, 2024, 2025]);
    assert.deepEqual(
      forecast.years.map((row) => row.year),
      [2028, 2029, 2030],
    );

    const year2028 = forecast.years[0]!;
    closeTo(year2028.marketBase, 1000 * 0.94);
    closeTo(year2028.marketLow, 1000 * 0.91);
    closeTo(year2028.marketHigh, 1000 * 0.97);
    closeTo(year2028.volvoSharePct, 40);
    closeTo(year2028.volvoBase, 1000 * 0.94 * 0.4);

    const year2030 = forecast.years[2]!;
    closeTo(year2030.marketBase, 1000 * 0.94 ** 3);
    closeTo(year2030.volvoHigh, 1000 * 0.97 ** 3 * 0.4);
    assert.match(forecast.method, /2027/);
    assert.match(forecast.method, /SSB, ordreinngang, sesong og fornyelse brukes ikke/);
  });

  it("moves Volvo share from the 2027 TMF share toward the historical share", () => {
    const rows = [
      ...fillSegment([2023], "Construction", () => 100, 0.5),
      ...fillSegment([2024], "Construction", () => 100, 0.4),
      ...fillSegment([2025], "Construction", () => 100, 0.3),
    ];
    const forecast = buildTmfLongRangeForecast({
      rows,
      reference: DECEMBER_2026,
      anchorYear: 2027,
      anchorMarket: 1000,
      volvoSharePct: 46,
    });

    // Volumvektet historikk: (50+40+30) / 3 = 40 %.
    closeTo(forecast.historicalVolvoSharePct ?? 0, 40);
    closeTo(forecast.years[0]!.volvoSharePct, 46 + (1 / 3) * (40 - 46));
    closeTo(forecast.years[1]!.volvoSharePct, 46 + (2 / 3) * (40 - 46));
    closeTo(forecast.years[2]!.volvoSharePct, 40);
    closeTo(
      forecast.years[0]!.volvoBase,
      forecast.years[0]!.marketBase * (forecast.years[0]!.volvoSharePct / 100),
    );
    assert.match(forecast.method, /like steg/);
  });

  it("holds the anchor flat when fewer than two complete years exist", () => {
    const rows = fillSegment([2025], "Construction", () => 50);
    const forecast = buildTmfLongRangeForecast({
      rows,
      reference: DECEMBER_2026,
      anchorYear: 2027,
      anchorMarket: 800,
      volvoSharePct: 25,
    });

    assert.equal(forecast.rawCagrPct, null);
    assert.equal(forecast.baseGrowthPct, 0);
    closeTo(forecast.years[0]!.marketBase, 800);
    // Bare ett fullført år: historisk andel er 40 %, og 2030 lander der.
    closeTo(forecast.historicalVolvoSharePct ?? 0, 40);
    closeTo(forecast.years[2]!.volvoSharePct, 40);
    closeTo(forecast.years[2]!.volvoBase, 800 * 0.4);
  });

  it("does not use the incomplete current year in the CAGR", () => {
    const rows = [
      ...fillSegment([2023, 2024, 2025], "Construction", () => 100),
      ...[1, 2, 3].map((month) => ({
        month: `2026-${String(month).padStart(2, "0")}-01`,
        count: 10,
      })),
    ];
    const forecast = buildTmfLongRangeForecast({
      rows,
      reference: DECEMBER_2026,
      anchorYear: 2027,
      anchorMarket: 1200,
      volvoSharePct: 30,
    });

    closeTo(forecast.rawCagrPct ?? 1, 0);
    closeTo(forecast.years[1]!.marketBase, 1200);
  });

  it("returns no years once the anchor is already at the horizon", () => {
    const forecast = buildTmfLongRangeForecast({
      rows: fillSegment([2028, 2029], "Construction", () => 10),
      reference: new Date(2030, 5, 1),
      anchorYear: 2031,
      anchorMarket: 500,
      volvoSharePct: 40,
    });
    assert.equal(forecast.years.length, 0);
  });
});
