import { assertExportRateLimit } from "@/lib/auth/export-rate-limit";
import {
  apiErrorResponse,
  requireApiPageAccess,
} from "@/lib/auth/api-access";
import {
  exportFilename,
  excelResponse,
  toExcelWorkbookBuffer,
  type ExportColumn,
  type ExcelSheet,
} from "@/lib/export/excel";
import { parseTmfEstimateInput } from "@/lib/tmf/adjustments";
import { getTmfEstimate } from "@/lib/tmf/queries";

function round(value: number): number {
  return Math.round(value);
}

export async function GET(request: Request) {
  try {
    const user = await requireApiPageAccess("tmf");
    const limited = await assertExportRateLimit({
      request,
      userId: user.id,
      route: "tmf",
    });
    if (limited) return limited;

    const { searchParams } = new URL(request.url);
    const input = parseTmfEstimateInput({
      scenario: searchParams.get("scenario") ?? undefined,
      adj: searchParams.get("adj") ?? undefined,
      volvo: searchParams.get("volvo") ?? undefined,
    });

    const estimate = await getTmfEstimate(input);
  const { currentYear, nextYear, confidence, calibration, longRange } = estimate;

  const summaryRows = [
    {
      label: `YTD faktisk ${currentYear.year}`,
      value: currentYear.total.ytdActual,
    },
    {
      label: `YTD justert prognose ${currentYear.year}`,
      value: round(currentYear.total.ytdAdjustedForecast),
    },
    {
      label: `Årsprognose ${currentYear.year}`,
      value: round(currentYear.total.annualAdjustedForecast),
    },
    {
      label: `TMF totalt ${nextYear.year} (P50)`,
      value: round(nextYear.total.annualMarket),
    },
    {
      label: `TMF ${nextYear.year} P10`,
      value: round(confidence.market.p10),
    },
    {
      label: `TMF ${nextYear.year} P90`,
      value: round(confidence.market.p90),
    },
    {
      label: `Volvo-estimat ${nextYear.year} (P50)`,
      value: round(nextYear.total.annualVolvo),
    },
    {
      label: `Volvo ${nextYear.year} P10`,
      value: round(confidence.volvo.p10),
    },
    {
      label: `Volvo ${nextYear.year} P90`,
      value: round(confidence.volvo.p90),
    },
    {
      label: `Volvo-andel ${nextYear.year} (%)`,
      value: Number(nextYear.total.volvoSharePct.toFixed(1)),
    },
    {
      label: `EMOB ${nextYear.year}`,
      value: round(nextYear.total.annualEmob),
    },
    {
      label: `Diesel ${nextYear.year}`,
      value: round(nextYear.total.annualDiesel),
    },
    {
      label: `Gass ${nextYear.year}`,
      value: round(nextYear.total.annualGas),
    },
    {
      label: `Annet ${nextYear.year}`,
      value: round(nextYear.total.annualOther),
    },
    {
      label: `EMOB-andel ${nextYear.year} (%)`,
      value: Number(nextYear.total.emobSharePct.toFixed(1)),
    },
    {
      label: `Diesel-andel ${nextYear.year} (%)`,
      value: Number(nextYear.total.dieselSharePct.toFixed(1)),
    },
    {
      label: `Gass-andel ${nextYear.year} (%)`,
      value: Number(nextYear.total.gasSharePct.toFixed(1)),
    },
    {
      label: `Annet-andel ${nextYear.year} (%)`,
      value: Number(nextYear.total.otherSharePct.toFixed(1)),
    },
    {
      label: `${currentYear.year} anslått landing`,
      value: round(currentYear.total.annualLandingEstimate),
    },
    {
      label: `${currentYear.year} mnd med faktiske tall`,
      value: currentYear.total.landingActualMonths,
    },
    { label: "Scenario", value: estimate.scenarioLabel },
    {
      label: "Trendvekt (kalibrert)",
      value: calibration.trendWeight,
    },
    {
      label: "Andelsvekt (kalibrert, Volvo-MAPE)",
      value: calibration.shareTrendWeight,
    },
    {
      label: "Volvo-MAPE ved andelsvekt (%)",
      value: Number(calibration.volvoMapeAtWeight.toFixed(1)),
    },
    {
      label: "Volvo-MAPE rullerende andel (%)",
      value: Number(calibration.volvoMapeTrailing.toFixed(1)),
    },
    {
      label: "Pipeline-effekt Volvo (%)",
      value: Number(nextYear.commercialSignal.effectPct.toFixed(1)),
    },
    {
      label: "Fornyelsespulje-effekt marked (%)",
      value: Number(nextYear.renewalSignal.effectPct.toFixed(1)),
    },
    {
      label: "SSB-signalvekt",
      value: calibration.signalWeight,
    },
    {
      label: "SSB-makrovekt (alle segmenter)",
      value: calibration.macroWeight,
    },
    {
      label: "MAPE samme modell uten SSB (%)",
      value: Number(calibration.noSsbMape.toFixed(1)),
    },
    {
      label: `MAPE levert modell (%) – setter bånd`,
      value: Number(confidence.mapeUsed.toFixed(1)),
    },
    {
      label: "Bånd nedside (%)",
      value: Number(confidence.downsidePct.toFixed(1)),
    },
    {
      label: "Bånd oppside (%)",
      value: Number(confidence.upsidePct.toFixed(1)),
    },
    {
      label: "Volvo-bånd MAPE (%)",
      value: Number(confidence.volvoMapeUsed.toFixed(1)),
    },
    {
      label: "Volvo-bånd nedside (%)",
      value: Number(confidence.volvoDownsidePct.toFixed(1)),
    },
    {
      label: "Volvo-bånd oppside (%)",
      value: Number(confidence.volvoUpsidePct.toFixed(1)),
    },
    {
      label: "Scope",
      value: "OFV nyregistreringer N3 ≥16t (ikke leveranser)",
    },
    {
      label: "Langsiktig markedsnivå",
      value: longRange.longRunLevel == null ? "" : round(longRange.longRunLevel),
    },
    {
      label: "Historisk standardavvik, årlig marked",
      value: longRange.annualStdev == null ? "" : round(longRange.annualStdev),
    },
    {
      label: "Backtest MAPE gjennomsnittsmodell (%)",
      value:
        longRange.backtest.meanReversionMapePct == null
          ? ""
          : Number(longRange.backtest.meanReversionMapePct.toFixed(1)),
    },
    {
      label: "Backtest MAPE gammel CAGR-modell (%)",
      value:
        longRange.backtest.cagrMapePct == null
          ? ""
          : Number(longRange.backtest.cagrMapePct.toFixed(1)),
    },
    {
      label: "Historisk Volvo-andel, langtidsprognose (%)",
      value:
        longRange.historicalVolvoSharePct == null
          ? ""
          : Number(longRange.historicalVolvoSharePct.toFixed(1)),
    },
    ...longRange.years.flatMap((row) => [
      {
        label: `Enkel prognose marked ${row.year} basis`,
        value: round(row.marketBase),
      },
      {
        label: `Enkel prognose Volvo ${row.year} basis`,
        value: round(row.volvoBase),
      },
    ]),
  ];

  const summaryColumns: ExportColumn<(typeof summaryRows)[number]>[] = [
    { header: "Nøkkeltall", value: (row) => row.label },
    { header: "Verdi", value: (row) => row.value },
  ];

  const nextYearSegmentColumns: ExportColumn<(typeof nextYear.segments)[number]>[] = [
    { header: "Segment", value: (row) => row.label },
    {
      header: "Trend brukt (%)",
      value: (row) => Number((nextYear.trendWeight * row.trend.cagrPct).toFixed(1)),
    },
    {
      header: "Trend målt (%)",
      value: (row) => Number(row.trend.cagrPct.toFixed(1)),
    },
    {
      header: "Trend historisk CAGR (%)",
      value: (row) => Number(row.trend.historicalCagrPct.toFixed(1)),
    },
    {
      header: "Trend YTD (%)",
      value: (row) =>
        row.trend.ytdMomentumPct == null
          ? ""
          : Number(row.trend.ytdMomentumPct.toFixed(1)),
    },
    {
      header: "YTD-vekt",
      value: (row) => Number(row.trend.ytdWeight.toFixed(2)),
    },
    { header: "Driverfaktor", value: (row) => Number(row.driverMultiplier.toFixed(2)) },
    {
      header: "Analytikerjustering (%)",
      value: (row) => row.analystAdjustmentPct || 0,
    },
    { header: "Marked", value: (row) => round(row.annualMarket) },
    {
      header: "EMOB-andel (%)",
      value: (row) => Number(row.emobSharePct.toFixed(1)),
    },
    { header: "EMOB", value: (row) => round(row.annualEmob) },
    { header: "Diesel", value: (row) => round(row.annualDiesel) },
    { header: "Gass", value: (row) => round(row.annualGas) },
    {
      header: "Annet",
      value: (row) => round(row.annualOther),
    },
    {
      header: "Volvo-andel brukt (%)",
      value: (row) => Number(row.volvoSharePct.toFixed(1)),
    },
    {
      header: "Volvo-andel 12 mnd (%)",
      value: (row) => Number(row.volvoShareTrailingPct.toFixed(1)),
    },
    {
      header: "Volvo-andel YTD (%)",
      value: (row) =>
        row.volvoShareYtdPct == null ? "" : Number(row.volvoShareYtdPct.toFixed(1)),
    },
    {
      header: "Volvo overstyrt",
      value: (row) => (row.volvoShareOverridden ? "Ja" : "Nei"),
    },
    { header: "Volvo-estimat", value: (row) => round(row.annualVolvo) },
    {
      header: "Marked P10",
      value: (row) =>
        round(
          confidence.segments.find((band) => band.pabygg === String(row.pabygg))?.market
            .p10 ?? 0,
        ),
    },
    {
      header: "Marked P90",
      value: (row) =>
        round(
          confidence.segments.find((band) => band.pabygg === String(row.pabygg))?.market
            .p90 ?? 0,
        ),
    },
  ];

  const monthlyColumns: ExportColumn<(typeof currentYear.total.monthly)[number]>[] = [
    { header: "Måned", value: (row) => row.monthLabel },
    { header: "Faktisk", value: (row) => row.actual },
    { header: "Baseline", value: (row) => round(row.forecast) },
    { header: "Justert prognose", value: (row) => round(row.adjustedForecast) },
  ];

  const nextYearMonthly = nextYear.total.monthly.map((row) => ({
    monthLabel: row.monthLabel,
    forecast: round(row.forecast),
    adjustedForecast: round(row.adjustedForecast),
  }));

  const nextYearMonthlyColumns: ExportColumn<(typeof nextYearMonthly)[number]>[] = [
    { header: "Måned", value: (row) => row.monthLabel },
    { header: "Baseline", value: (row) => row.forecast },
    { header: "Justert prognose", value: (row) => row.adjustedForecast },
  ];

  const segmentMonthlyRows = nextYear.segments.flatMap((segment) =>
    segment.monthly.map((month) => ({
      segment: segment.label,
      month: month.monthLabel,
      market: round(month.adjustedForecast),
      volvo: round(month.adjustedForecast * (segment.volvoSharePct / 100)),
    })),
  );

  const segmentMonthlyColumns: ExportColumn<(typeof segmentMonthlyRows)[number]>[] = [
    { header: "Segment", value: (row) => row.segment },
    { header: "Måned", value: (row) => row.month },
    { header: "Marked", value: (row) => row.market },
    { header: "Volvo-estimat", value: (row) => row.volvo },
  ];

  const longRangeColumns: ExportColumn<(typeof longRange.years)[number]>[] = [
    { header: "År", value: (row) => row.year },
    { header: "Marked lav", value: (row) => round(row.marketLow) },
    { header: "Marked basis", value: (row) => round(row.marketBase) },
    { header: "Marked høy", value: (row) => round(row.marketHigh) },
    { header: "Volvo-andel (%)", value: (row) => Number(row.volvoSharePct.toFixed(1)) },
    { header: "Volvo lav", value: (row) => round(row.volvoLow) },
    { header: "Volvo basis", value: (row) => round(row.volvoBase) },
    { header: "Volvo høy", value: (row) => round(row.volvoHigh) },
  ];

  const buffer = toExcelWorkbookBuffer([
    { name: "Sammendrag", rows: summaryRows, columns: summaryColumns },
    {
      name: "Enkel prognose",
      rows: longRange.years,
      columns: longRangeColumns,
    },
    {
      name: `Neste år ${nextYear.year}`,
      rows: nextYear.segments,
      columns: nextYearSegmentColumns,
    },
    {
      name: `Måned ${currentYear.year}`,
      rows: currentYear.total.monthly,
      columns: monthlyColumns,
    },
    {
      name: `Måned ${nextYear.year}`,
      rows: nextYearMonthly,
      columns: nextYearMonthlyColumns,
    },
    {
      name: "Segment månedlig",
      rows: segmentMonthlyRows,
      columns: segmentMonthlyColumns,
    },
  ] as ExcelSheet<unknown>[]);

  return excelResponse(
    buffer,
    exportFilename(`tmf-${estimate.scenario}-${nextYear.year}`),
  );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
