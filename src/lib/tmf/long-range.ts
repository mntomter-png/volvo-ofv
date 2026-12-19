/**
 * Enkel langtidsfremskriving etter den detaljerte nesteårsprognosen.
 *
 * En CAGR fra de siste tre årene forlenger siste topp eller bunn.
 * Her går markedet fra neste års TMF mot gjennomsnittet av alle
 * fullførte år siden 2020. Volvo-andelen går mot historisk andel
 * i de samme årene.
 */

export const LONG_RANGE_THROUGH_YEAR = 2030;
/** Første år med OFV-historikk i TMF. Tidligere år finnes ikke i grunnlaget. */
export const LONG_RANGE_HISTORY_START_YEAR = 2020;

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

export interface TmfLongRangeBacktest {
  observations: number;
  /** MAPE for gjennomsnittsmodellen, i prosent. Null når historikken er for kort. */
  meanReversionMapePct: number | null;
  /** MAPE for den gamle CAGR-modellen på de samme årene. */
  cagrMapePct: number | null;
  note: string;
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
  /** Gjennomsnittlig årlig marked i de fullførte årene. Null uten historikk. */
  longRunLevel: number | null;
  /** Utvalgets standardavvik i årlig marked. Brukes som båndbredde i 2030. */
  annualStdev: number | null;
  backtest: TmfLongRangeBacktest;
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
): TmfLongRangeHistoryYear[] {
  const totals: TmfLongRangeHistoryYear[] = [];
  for (let year = LONG_RANGE_HISTORY_START_YEAR; year <= lastCompleteYear; year += 1) {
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

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sampleStdev(values: number[]): number | null {
  if (values.length < 2) return null;
  const avg = mean(values);
  if (avg == null) return null;
  const variance =
    values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function historicalSharePct(totals: TmfLongRangeHistoryYear[]): number | null {
  const market = totals.reduce((sum, row) => sum + row.total, 0);
  const volvo = totals.reduce((sum, row) => sum + row.volvo, 0);
  if (market <= 0) return null;
  return (volvo / market) * 100;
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

function pathValue(anchor: number, level: number, steps: number, horizonSteps: number): number {
  if (horizonSteps <= 0) return anchor;
  const weight = Math.min(1, steps / horizonSteps);
  return anchor + weight * (level - anchor);
}

function formatPct(value: number): string {
  return `${value.toFixed(1).replace(".", ",")} %`;
}

function formatLevel(value: number): string {
  return new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 0 }).format(Math.round(value));
}

/** Gammel metode, bare til backtest: CAGR siste tre år, klippet til ±6 %. */
function oldCagrForecast(history: TmfLongRangeHistoryYear[], originYear: number, horizon: number): number | null {
  const window = history.filter((row) => row.year >= originYear - 2 && row.year <= originYear);
  if (window.length < 3) return null;
  const first = window[0]!;
  const last = window.at(-1)!;
  if (first.year !== originYear - 2 || last.year !== originYear || first.total <= 0) return null;
  const raw = Math.pow(last.total / first.total, 1 / 2) - 1;
  const growth = clamp(raw, -0.06, 0.06);
  const origin = history.find((row) => row.year === originYear);
  if (!origin) return null;
  return origin.total * (1 + growth) ** horizon;
}

function meanReversionForecast(
  history: TmfLongRangeHistoryYear[],
  originYear: number,
  horizon: number,
): number | null {
  const known = history.filter((row) => row.year <= originYear);
  const origin = known.find((row) => row.year === originYear);
  const level = mean(known.map((row) => row.total));
  if (!origin || level == null || known.length < 2) return null;
  return pathValue(origin.total, level, horizon, 3);
}

/**
 * Fra hvert år med minst tre forutgående år: prognose 1–3 år fram,
 * bare mot faktiske år som allerede er fullført.
 */
export function backtestLongRangeMarket(
  history: TmfLongRangeHistoryYear[],
): TmfLongRangeBacktest {
  const byYear = new Map(history.map((row) => [row.year, row.total]));
  const newErrors: number[] = [];
  const oldErrors: number[] = [];

  for (const origin of history) {
    for (let horizon = 1; horizon <= 3; horizon += 1) {
      const actual = byYear.get(origin.year + horizon);
      if (actual == null || actual <= 0) continue;
      const next = meanReversionForecast(history, origin.year, horizon);
      const old = oldCagrForecast(history, origin.year, horizon);
      if (next == null || old == null) continue;
      newErrors.push(Math.abs(next - actual) / actual);
      oldErrors.push(Math.abs(old - actual) / actual);
    }
  }

  if (newErrors.length === 0) {
    return {
      observations: 0,
      meanReversionMapePct: null,
      cagrMapePct: null,
      note: "Historikken er for kort til å teste tre år fram.",
    };
  }

  const meanReversionMapePct = (mean(newErrors) ?? 0) * 100;
  const cagrMapePct = (mean(oldErrors) ?? 0) * 100;
  return {
    observations: newErrors.length,
    meanReversionMapePct,
    cagrMapePct,
    note:
      `På ${newErrors.length} historiske prognoser 1–3 år fram var gjennomsnittlig absolutt feil ` +
      `${formatPct(meanReversionMapePct)} for gjennomsnittsmodellen og ${formatPct(cagrMapePct)} for CAGR-modellen.`,
  };
}

function methodText(forecast: Omit<TmfLongRangeForecast, "method" | "years">): string {
  const history =
    forecast.historyYears.length >= 2
      ? `${forecast.historyYears[0]}–${forecast.historyYears.at(-1)}`
      : "for kort historikk";
  const level =
    forecast.longRunLevel == null
      ? "uten langsiktig nivå"
      : `langsiktig nivå ${formatLevel(forecast.longRunLevel)}, snittet for ${history}`;
  const band =
    forecast.annualStdev == null
      ? "Lav og høy kan ikke beregnes uten minst to fullførte år."
      : `Lav og høy er basis ± ett historisk standardavvik (${formatLevel(forecast.annualStdev)}), skalert med kvadratroten av horisonten.`;
  const share =
    forecast.historicalVolvoSharePct == null
      ? `Volvo-andelen blir stående på ${formatPct(forecast.volvoSharePct)} fra ${forecast.anchorYear}, fordi historisk andel mangler.`
      : `Volvo-andelen starter på ${formatPct(forecast.volvoSharePct)} fra ${forecast.anchorYear} og går i like steg mot historisk andel ${formatPct(forecast.historicalVolvoSharePct)} (${history}, volumvektet). I ${LONG_RANGE_THROUGH_YEAR} er andelen lik den historiske.`;
  return (
    `Utgangspunktet er TMF-prognosen for ${forecast.anchorYear}. ` +
    `Deretter går markedet i like steg mot ${level}. ` +
    `${band} ` +
    `${share} ` +
    `SSB, ordreinngang, sesong og fornyelse brukes ikke etter ${forecast.anchorYear}. ` +
    forecast.backtest.note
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
  const historyTotals = completeYearTotals(input.rows, lastCompleteYear);
  const totals = historyTotals.map((row) => row.total);
  const longRunLevel = mean(totals);
  const annualStdev = sampleStdev(totals);
  const anchorSharePct = clamp(input.volvoSharePct, 0, 100);
  const historicalVolvoSharePct = historicalSharePct(historyTotals);
  const anchorMarket = Math.max(0, input.anchorMarket);
  const horizonSteps = Math.max(0, throughYear - input.anchorYear);
  const level = longRunLevel ?? anchorMarket;
  const backtest = backtestLongRangeMarket(historyTotals);

  const years: TmfLongRangeYear[] = [];
  for (let year = input.anchorYear + 1; year <= throughYear; year += 1) {
    const stepsFromAnchor = year - input.anchorYear;
    const marketBase = pathValue(anchorMarket, level, stepsFromAnchor, horizonSteps);
    const scale =
      horizonSteps > 0 ? Math.sqrt(stepsFromAnchor / horizonSteps) : 0;
    const halfWidth = (annualStdev ?? 0) * scale;
    const marketLow = Math.max(0, marketBase - halfWidth);
    const marketHigh = marketBase + halfWidth;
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
    longRunLevel,
    annualStdev,
    backtest,
  };

  return {
    ...draft,
    years,
    method: methodText(draft),
  };
}
