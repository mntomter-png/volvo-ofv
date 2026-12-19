import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  backtestLongRangeMarket,
  buildTmfLongRangeForecast,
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
  it("moves the market from the 2027 anchor toward the long-run average", () => {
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

    // Snitt av 1200, 1080 og 972 er 1084. 2026 er ikke fullført og telles ikke.
    const level = (1200 + 1080 + 972) / 3;
    closeTo(forecast.longRunLevel ?? 0, level);
    assert.deepEqual(forecast.historyYears, [2023, 2024, 2025]);
    assert.deepEqual(
      forecast.years.map((row) => row.year),
      [2028, 2029, 2030],
    );

    const year2028 = forecast.years[0]!;
    const year2030 = forecast.years[2]!;
    closeTo(year2028.marketBase, 1000 + (level - 1000) / 3);
    closeTo(year2030.marketBase, level);
    assert.ok(forecast.annualStdev != null && forecast.annualStdev > 0);
    closeTo(year2030.marketHigh - year2030.marketBase, forecast.annualStdev ?? 0);
    closeTo(year2028.marketHigh - year2028.marketBase, (forecast.annualStdev ?? 0) * Math.sqrt(1 / 3));
    closeTo(year2028.volvoSharePct, 40);
    closeTo(year2028.volvoBase, year2028.marketBase * 0.4);
    assert.match(forecast.method, /like steg/);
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

    closeTo(forecast.historicalVolvoSharePct ?? 0, 40);
    closeTo(forecast.years[0]!.volvoSharePct, 46 + (1 / 3) * (40 - 46));
    closeTo(forecast.years[1]!.volvoSharePct, 46 + (2 / 3) * (40 - 46));
    closeTo(forecast.years[2]!.volvoSharePct, 40);
    closeTo(
      forecast.years[0]!.volvoBase,
      forecast.years[0]!.marketBase * (forecast.years[0]!.volvoSharePct / 100),
    );
  });

  it("stays at the anchor when history is too short for a level", () => {
    const forecast = buildTmfLongRangeForecast({
      rows: [],
      reference: DECEMBER_2026,
      anchorYear: 2027,
      anchorMarket: 800,
      volvoSharePct: 25,
    });

    assert.equal(forecast.longRunLevel, null);
    assert.equal(forecast.annualStdev, null);
    closeTo(forecast.years[0]!.marketBase, 800);
    closeTo(forecast.years[2]!.marketLow, 800);
    closeTo(forecast.years[2]!.volvoBase, 200);
  });

  it("does not use the incomplete current year in the long-run level", () => {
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

    closeTo(forecast.longRunLevel ?? 0, 1200);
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

describe("backtestLongRangeMarket", () => {
  it("scores mean reversion against the old CAGR method on completed years", () => {
    const history = [
      { year: 2020, total: 4052, volvo: 1340, volvoSharePct: 33 },
      { year: 2021, total: 4219, volvo: 1468, volvoSharePct: 35 },
      { year: 2022, total: 4052, volvo: 1638, volvoSharePct: 40 },
      { year: 2023, total: 4802, volvo: 1975, volvoSharePct: 41 },
      { year: 2024, total: 4784, volvo: 1889, volvoSharePct: 39 },
      { year: 2025, total: 3965, volvo: 1349, volvoSharePct: 34 },
    ];
    const result = backtestLongRangeMarket(history);
    assert.equal(result.observations, 6);
    assert.ok(result.meanReversionMapePct != null);
    assert.ok(result.cagrMapePct != null);
    assert.ok((result.meanReversionMapePct ?? 99) < (result.cagrMapePct ?? 0));
    assert.match(result.note, /gjennomsnittsmodellen/);
  });
});
