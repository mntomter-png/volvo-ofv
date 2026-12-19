import { formatNumber, formatPercent } from "@/lib/format";
import type { TmfLongRangeForecast } from "@/lib/tmf/long-range";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function TmfLongRangePanel({ forecast }: { forecast: TmfLongRangeForecast }) {
  if (forecast.years.length === 0) return null;

  const firstYear = forecast.years[0]!.year;
  const lastYear = forecast.years.at(-1)!.year;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-semibold text-lg">
          Enkel prognose {firstYear}–{lastYear}
        </h2>
        <p className="text-muted-foreground text-sm">
          Lengre horisont enn den detaljerte modellen. Markedet går fra neste års
          TMF mot det historiske gjennomsnittet, ikke videre langs siste nedtur.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Utgangspunkt {forecast.anchorYear}</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatNumber(Math.round(forecast.anchorMarket))}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground text-xs">
              TMF-marked i valgt scenario. Volvo-andel{" "}
              {formatPercent(forecast.volvoSharePct, 1)} % er startpunktet.
              {forecast.historicalVolvoSharePct == null
                ? " Historisk andel mangler, så andelen blir stående."
                : ` Deretter går andelen i like steg mot historisk ${formatPercent(forecast.historicalVolvoSharePct, 1)} %.`}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Langsiktig nivå</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {forecast.longRunLevel == null
                ? "–"
                : formatNumber(Math.round(forecast.longRunLevel))}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground text-xs">
              {forecast.historyYears.length === 0
                ? "Ingen fullførte år å snitte."
                : `Snitt for ${forecast.historyYears[0]}–${forecast.historyYears.at(-1)}. ${lastYear} er satt lik dette nivået.`}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Historisk svingning</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {forecast.annualStdev == null
                ? "–"
                : `±${formatNumber(Math.round(forecast.annualStdev))}`}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground text-xs">
              Ett standardavvik i årlig marked. Båndet er smalere nærmere{" "}
              {forecast.anchorYear}.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            Marked og Volvo {firstYear}–{lastYear}
          </CardTitle>
          <CardDescription>{forecast.method}</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="pb-3 pr-4 font-medium">År</th>
                <th className="pb-3 pr-4 text-right font-medium">Marked lav</th>
                <th className="pb-3 pr-4 text-right font-medium">Marked basis</th>
                <th className="pb-3 pr-4 text-right font-medium">Marked høy</th>
                <th className="pb-3 pr-4 text-right font-medium">Volvo-andel</th>
                <th className="pb-3 pr-4 text-right font-medium">Volvo basis</th>
                <th className="pb-3 text-right font-medium">Volvo lav–høy</th>
              </tr>
            </thead>
            <tbody>
              {forecast.years.map((row) => (
                <tr key={row.year} className="border-b border-border/50">
                  <td className="py-3 pr-4 font-medium tabular-nums">{row.year}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">
                    {formatNumber(Math.round(row.marketLow))}
                  </td>
                  <td className="py-3 pr-4 text-right tabular-nums font-medium">
                    {formatNumber(Math.round(row.marketBase))}
                  </td>
                  <td className="py-3 pr-4 text-right tabular-nums">
                    {formatNumber(Math.round(row.marketHigh))}
                  </td>
                  <td className="py-3 pr-4 text-right tabular-nums">
                    {formatPercent(row.volvoSharePct, 1)} %
                  </td>
                  <td className="py-3 pr-4 text-right tabular-nums">
                    {formatNumber(Math.round(row.volvoBase))}
                  </td>
                  <td className="py-3 text-right tabular-nums">
                    {formatNumber(Math.round(row.volvoLow))}–
                    {formatNumber(Math.round(row.volvoHigh))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {forecast.historyTotals.length > 0 ? (
            <p className="mt-4 text-muted-foreground text-xs">
              Historikk brukt i nivå og andel:{" "}
              {forecast.historyTotals
                .map(
                  (row) =>
                    `${row.year}: ${formatNumber(row.total)} marked, Volvo ${formatPercent(row.volvoSharePct, 1)} %`,
                )
                .join(" · ")}
              .
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
