/**
 * Enkel langtidsfremskriving etter den detaljerte nesteårsprognosen.
 *
 * Nærårsmodellen bruker SSB, sesong, trend, ordre og fornyelse. De signalene
 * rekker ikke tre–fire år fram. Markedet starter i neste års TMF og flyttes
 * med historisk årsvekst. Volvo-andelen går fra neste års TMF-andel mot
 * historisk andel i de samme fullførte årene.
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
  volvo_count?: number;
}

export interface TmfLongRangeHistoryYear {
  year: number;
  total: number;
  volvo: number;
  volvoSharePct: number;
}

export interface TmfLongRangeYear {
  year: number;
  /** Antall år etter ankeråret. 2028 er 1 når ankeret er 2027. */
  stepsFromAnchor: number;
  marketLow: number;
  marketBase: number;
  marketHigh: number;
  /** Beregnet Volvo-andel for året (%). */
  volvoSharePct: number;
  volvoLow: number;
  volvoBase: number;
  volvoHigh: number;
}

export interface TmfLongRangeForecast {
  anchorYear: number;
  anchorMarket: number;
  /** Volvo-andel fra neste års TMF (%). Startpunktet for andelsbanen. */
  volvoSharePct: number;
  /** Volumvektet Volvo-andel i de fullførte historikkårene (%). Null uten historikk. */
  historicalVolvoSharePct: number | null;
  historyYears: number[];
  historyTotals: TmfLongRangeHistoryYear[];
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
): TmfLongRangeHistoryYear[] {
  const totals: TmfLongRangeHistoryYear[] = [];
  for (let year = lastCompleteYear - yearCount + 1; year <= lastCompleteYear; year += 1) {
    const months = new Set<number>();
    let total = 0;
    let volvo = 0;
    for (const row of rows) {
      if (yearFromMonth(row.month) !== year) continue;
      months.add(monthFromMonth(row.month));
      total += row.count;
      volvo += row.volvo_count ?? 0;
    }
    if (months.size === 12 && total > 0) {
      totals.push({
        year,
        total,
        volvo,
        volvoSharePct: (volvo / total) * 100,
      });
    }
  }
  return totals;
}

function cagrPct(totals: TmfLongRangeHistoryYear[]): number | null {
  if (totals.length < 2) return null;
  const first = totals[0]!;
  const last = totals.at(-1)!;
  const span = last.year - first.year;
  if (span <= 0 || first.total <= 0 || last.total <= 0) return null;
  return (Math.pow(last.total / first.total, 1 / span) - 1) * 100;
}

function historicalSharePct(totals: TmfLongRangeHistoryYear[]): number | null {
  const market = totals.reduce((sum, row) => sum + row.total, 0);
  const volvo = totals.reduce((sum, row) => sum + row.volvo, 0);
  if (market <= 0) return null;
  return (volvo / market) * 100;
}

function project(anchor: number, growthPct: number, steps: number): number {
  return anchor * Math.pow(1 + growthPct / 100, steps);
}

/**
 * Andelen går i like steg fra neste års TMF-andel til historisk andel.
 * Siste år på horisonten, normalt 2030, er lik den historiske andelen.
 */
function shareForStep(
  anchorSharePct: number,
  historicalSharePct: number | null,
  stepsFromAnchor: number,
  horizonSteps: number,
): number {
  if (historicalSharePct == null || horizonSteps <= 0) return anchorSharePct;
  const weight = Math.min(1, stepsFromAnchor / horizonSteps);
  return anchorSharePct + weight * (historicalSharePct - anchorSharePct);
}

function formatPct(value: number): string {
  return `${value.toFixed(1).replace(".", ",")} %`;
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
  const share =
    forecast.historicalVolvoSharePct == null
      ? `Volvo-andelen blir stående på ${formatPct(forecast.volvoSharePct)} fra ${forecast.anchorYear}, fordi historisk andel mangler.`
      : `Volvo-andelen starter på ${formatPct(forecast.volvoSharePct)} fra ${forecast.anchorYear} og går i like steg mot historisk andel ${formatPct(forecast.historicalVolvoSharePct)} (${history}, volumvektet). I ${LONG_RANGE_THROUGH_YEAR} er andelen lik den historiske.`;
  return (
    `Utgangspunktet er TMF-prognosen for ${forecast.anchorYear}. ` +
    `Deretter endres markedet med ${forecast.baseGrowthPct.toFixed(1).replace(".", ",")} % per år ` +
    `(${raw} for ${history}, begrenset til ±${forecast.growthCapPct} %). ` +
    `Lav og høy er basisveksten ±${forecast.scenarioSpreadPp} prosentpoeng. ` +
    `${share} ` +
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
  const anchorSharePct = clamp(input.volvoSharePct, 0, 100);
  const historicalVolvoSharePct = historicalSharePct(historyTotals);
  const anchorMarket = Math.max(0, input.anchorMarket);
  const horizonSteps = Math.max(0, throughYear - input.anchorYear);

  const years: TmfLongRangeYear[] = [];
  for (let year = input.anchorYear + 1; year <= throughYear; year += 1) {
    const stepsFromAnchor = year - input.anchorYear;
    const marketLow = project(anchorMarket, lowGrowthPct, stepsFromAnchor);
    const marketBase = project(anchorMarket, baseGrowthPct, stepsFromAnchor);
    const marketHigh = project(anchorMarket, highGrowthPct, stepsFromAnchor);
    const volvoSharePct = clamp(
      shareForStep(
        anchorSharePct,
        historicalVolvoSharePct,
        stepsFromAnchor,
        horizonSteps,
      ),
      0,
      100,
    );
    const share = volvoSharePct / 100;
    years.push({
      year,
      stepsFromAnchor,
      marketLow,
      marketBase,
      marketHigh,
      volvoSharePct,
      volvoLow: marketLow * share,
      volvoBase: marketBase * share,
      volvoHigh: marketHigh * share,
    });
  }

  const draft = {
    anchorYear: input.anchorYear,
    anchorMarket,
    volvoSharePct: anchorSharePct,
    historicalVolvoSharePct,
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
