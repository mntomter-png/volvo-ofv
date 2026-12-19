import { formatNumber, formatPercent } from "@/lib/format";
import type { TmfForecastResult } from "@/lib/tmf/types";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface TmfForecastSummaryProps {
  forecast: TmfForecastResult;
}

function variancePct(actual: number, expected: number): number | null {
  if (expected === 0) return null;
  return ((actual - expected) / expected) * 100;
}

const MONTH_NAMES = [
  "januar",
  "februar",
  "mars",
  "april",
  "mai",
  "juni",
  "juli",
  "august",
  "september",
  "oktober",
  "november",
  "desember",
] as const;

export function TmfForecastSummary({ forecast }: TmfForecastSummaryProps) {
  const { total, year, scenarioLabel } = forecast;
  const ytdVariance = variancePct(total.ytdActual, total.ytdAdjustedForecast);
  const remainingForecast = Math.max(
    0,
    total.annualLandingEstimate - total.ytdActual,
  );
  const throughMonth = total.landingActualMonths;
  const throughLabel =
    throughMonth > 0 ? `t.o.m. ${MONTH_NAMES[throughMonth - 1]}` : "ingen full måned ennå";

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <Card>
        <CardHeader className="pb-2">
          <CardDescription>
            YTD faktisk {year} ({throughLabel})
          </CardDescription>
          <CardTitle className="text-2xl tabular-nums">
            {formatNumber(total.ytdActual)}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-xs">
            Nyregistrerte tunge lastebiler (alle merker). Inneværende måned er
            ikke med, fordi den ikke er ferdig.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardDescription>YTD justert prognose</CardDescription>
          <CardTitle className="text-2xl tabular-nums">
            {formatNumber(Math.round(total.ytdAdjustedForecast))}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-xs">
            Avvik:{" "}
            {ytdVariance == null ? (
              "–"
            ) : (
              <span
                className={
                  ytdVariance > 0
                    ? "font-medium text-emerald-600"
                    : ytdVariance < 0
                      ? "font-medium text-red-600"
                      : "font-medium"
                }
              >
                {ytdVariance > 0 ? "+" : ""}
                {formatPercent(ytdVariance)} %
              </span>
            )}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardDescription>Anslått landing {year} ({scenarioLabel})</CardDescription>
          <CardTitle className="text-2xl tabular-nums">
            {formatNumber(Math.round(total.annualLandingEstimate))}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-xs">
            {throughMonth} mnd faktisk + prognose for resten. Modellår uten
            faktiske tall: {formatNumber(Math.round(total.annualAdjustedForecast))}.
          </p>
          <p className="text-muted-foreground text-xs">
            EMOB {formatNumber(Math.round(total.annualEmob))} · diesel{" "}
            {formatNumber(Math.round(total.annualDiesel))} · gass{" "}
            {formatNumber(Math.round(total.annualGas))} · annet{" "}
            {formatNumber(Math.round(total.annualOther))}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardDescription>Resten av {year}</CardDescription>
          <CardTitle className="text-2xl tabular-nums">
            {formatNumber(Math.round(remainingForecast))}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-xs">
            Landing minus faktisk {throughLabel}. Sesongkalibrert mot{" "}
            {forecast.seasonalityYears[0]}–{forecast.seasonalityYears.at(-1)}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
