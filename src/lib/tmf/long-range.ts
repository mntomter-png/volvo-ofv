/**
 * Enkel langtidsfremskriving etter den detaljerte nesteårsprognosen.
 *
 * Nærårsmodellen bruker SSB, sesong, trend, ordre og fornyelse. De signalene
 * rekker ikke tre–fire år fram. Her låses nivået til neste års TMF, og
 * markedet flyttes bare med den historiske årsveksten i fullførte år.
 */

export const LONG_RANGE_THROUGH_YEAR = 2030;
export const LONG_RANGE_CAGR_YEARS = 3;
/** Årlig vekst klippes hit, så ett ekstremår ikke styrer 2028–2030. */
export const LONG_RANGE_GROWTH_CAP_PCT = 6;
/** Lav og høy ligger så mange prosentpoeng fra basisveksten. */
export const LONG_RANGE_SCENARIO_SPREAD_PP = 3;

export interface TmfLongRangeMarketRow {
  month: string;
  count: number;
}

export interface TmfLongRangeYear {
  year: number;
  /** Antall år etter ankeråret. 2028 er 1 når ankeret er 2027. */
  stepsFromAnchor: number;
  marketLow: number;
  marketBase: number;
  marketHigh: number;
  volvoLow: number;
  volvoBase: number;
  volvoHigh: number;
}

export interface TmfLongRangeForecast {
  anchorYear: number;
  anchorMarket: number;
  /** Volvo-andel fra neste års estimat, holdt fast (%). */
  volvoSharePct: number;
  historyYears: number[];
  historyTotals: { year: number; total: number }[];
  /** Målt CAGR før klipping (%). Null når historikken er for kort. */
  rawCagrPct: number | null;
  /** Vekst brukt i basis (%), etter klipping. */
  baseGrowthPct: number;
  lowGrowthPct: number;
  highGrowthPct: number;
  growthCapPct: number;
  scenarioSpreadPp: number;
  years: TmfLongRangeYear[];
  method: string;
}

function yearFromMonth(month: string): number {
  return Number.parseInt(month.slice(0, 4), 10);
}

function monthFromMonth(month: string): number {
  return Number.parseInt(month.slice(5, 7), 10);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function completeYearTotals(
  rows: TmfLongRangeMarketRow[],
  lastCompleteYear: number,
  yearCount: number,
): { year: number; total: number }[] {
  const totals: { year: number; total: number }[] = [];
  for (let year = lastCompleteYear - yearCount + 1; year <= lastCompleteYear; year += 1) {
    const months = new Set<number>();
    let total = 0;
    for (const row of rows) {
      if (yearFromMonth(row.month) !== year) continue;
      months.add(monthFromMonth(row.month));
      total += row.count;
    }
    if (months.size === 12 && total > 0) totals.push({ year, total });
  }
  return totals;
}

function cagrPct(totals: { year: number; total: number }[]): number | null {
  if (totals.length < 2) return null;
  const first = totals[0]!;
  const last = totals.at(-1)!;
  const span = last.year - first.year;
  if (span <= 0 || first.total <= 0 || last.total <= 0) return null;
  return (Math.pow(last.total / first.total, 1 / span) - 1) * 100;
}

function project(anchor: number, growthPct: number, steps: number): number {
  return anchor * Math.pow(1 + growthPct / 100, steps);
}

function methodText(forecast: Omit<TmfLongRangeForecast, "method" | "years">): string {
  const history =
    forecast.historyYears.length >= 2
      ? `${forecast.historyYears[0]}–${forecast.historyYears.at(-1)}`
      : "for kort historikk";
  const raw =
    forecast.rawCagrPct == null
      ? "ingen målbar CAGR"
      : `målt CAGR ${forecast.rawCagrPct.toFixed(1).replace(".", ",")} %`;
  return (
    `Utgangspunktet er TMF-prognosen for ${forecast.anchorYear}. ` +
    `Deretter endres markedet med ${forecast.baseGrowthPct.toFixed(1).replace(".", ",")} % per år ` +
    `(${raw} for ${history}, begrenset til ±${forecast.growthCapPct} %). ` +
    `Lav og høy er basisveksten ±${forecast.scenarioSpreadPp} prosentpoeng. ` +
    `Volvo-andelen holdes på ${forecast.volvoSharePct.toFixed(1).replace(".", ",")} % fra ${forecast.anchorYear}. ` +
    `SSB, ordreinngang, sesong og fornyelse brukes ikke etter ${forecast.anchorYear}.`
  );
}

export function buildTmfLongRangeForecast(input: {
  rows: TmfLongRangeMarketRow[];
  reference: Date;
  anchorYear: number;
  anchorMarket: number;
  volvoSharePct: number;
  throughYear?: number;
}): TmfLongRangeForecast {
  const throughYear = input.throughYear ?? LONG_RANGE_THROUGH_YEAR;
  const lastCompleteYear = input.reference.getFullYear() - 1;
  const historyTotals = completeYearTotals(
    input.rows,
    lastCompleteYear,
    LONG_RANGE_CAGR_YEARS,
  );
  const rawCagrPct = cagrPct(historyTotals);
  const baseGrowthPct = clamp(
    rawCagrPct ?? 0,
    -LONG_RANGE_GROWTH_CAP_PCT,
    LONG_RANGE_GROWTH_CAP_PCT,
  );
  const lowGrowthPct = baseGrowthPct - LONG_RANGE_SCENARIO_SPREAD_PP;
  const highGrowthPct = baseGrowthPct + LONG_RANGE_SCENARIO_SPREAD_PP;
  const share = clamp(input.volvoSharePct, 0, 100) / 100;
  const anchorMarket = Math.max(0, input.anchorMarket);

  const years: TmfLongRangeYear[] = [];
  for (let year = input.anchorYear + 1; year <= throughYear; year += 1) {
    const stepsFromAnchor = year - input.anchorYear;
    const marketLow = project(anchorMarket, lowGrowthPct, stepsFromAnchor);
    const marketBase = project(anchorMarket, baseGrowthPct, stepsFromAnchor);
    const marketHigh = project(anchorMarket, highGrowthPct, stepsFromAnchor);
    years.push({
      year,
      stepsFromAnchor,
      marketLow,
      marketBase,
      marketHigh,
      volvoLow: marketLow * share,
      volvoBase: marketBase * share,
      volvoHigh: marketHigh * share,
    });
  }

  const draft = {
    anchorYear: input.anchorYear,
    anchorMarket,
    volvoSharePct: clamp(input.volvoSharePct, 0, 100),
    historyYears: historyTotals.map((row) => row.year),
    historyTotals,
    rawCagrPct,
    baseGrowthPct,
    lowGrowthPct,
    highGrowthPct,
    growthCapPct: LONG_RANGE_GROWTH_CAP_PCT,
    scenarioSpreadPp: LONG_RANGE_SCENARIO_SPREAD_PP,
  };

  return {
    ...draft,
    years,
    method: methodText(draft),
  };
}
