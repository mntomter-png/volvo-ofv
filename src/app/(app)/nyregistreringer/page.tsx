import type { Metadata } from "next";

import { ExportExcelButton } from "@/components/export/export-excel-button";
import { PageHeader } from "@/components/layout/page-header";
import { LoadReportViewSelect } from "@/components/report-views/load-report-view-select";
import { NyregistreringerSaveReportViewButton } from "@/components/report-views/nyregistreringer-report-view-toolbar";
import { RegistrationsFiltersBar } from "@/components/registrations/registrations-filters";
import { RegistrationsTabNav } from "@/components/registrations/registrations-tab-nav";
import { DetaljerPanel } from "@/components/registrations/tabs/detaljer-panel";
import { KjoperePanel } from "@/components/registrations/tabs/kjopere-panel";
import { KontoerPanel } from "@/components/registrations/tabs/kontoer-panel";
import { MarkedPanel } from "@/components/registrations/tabs/marked-panel";
import { OversiktPanel } from "@/components/registrations/tabs/oversikt-panel";
import { PotentialPanel } from "@/components/registrations/tabs/potential-panel";
import { RegionPanel } from "@/components/registrations/tabs/region-panel";
import { FilterScopeNote } from "@/components/registrations/filter-scope-note";
import { registrationsExportParams } from "@/lib/registrations/export-params";
import { parseRegistrationsSearchParams } from "@/lib/registrations/filters";
import { getRegistrationFreshness } from "@/lib/registrations/freshness";
import { formatIsoDateNb } from "@/lib/format";
import { getRegistrationsPageData } from "@/lib/registrations/queries";
import { parseRegistrationsTab } from "@/lib/registrations/tabs";
import { parseCustomerParty } from "@/lib/ofv/customer-party";
import { parseExcludeChannel } from "@/lib/ofv/customer-quality";
import { POPULATION_DISTRICTS } from "@/lib/ofv/segmentation";
import { getReportViews } from "@/lib/report-views/queries";
import { getUserBrand } from "@/lib/brand/user-brand";
import {
  requirePageAccess,
  canManageFleetVins,
  canUseFleetRegionFilter,
  getUserRole,
} from "@/lib/auth/roles";
import { restrictFleetFilterForRole } from "@/lib/registrations/fleet-filter-access";

export const metadata: Metadata = {
  title: "Nyregistreringer",
};

export const dynamic = "force-dynamic";

const MONTH_NAMES = [
  "Januar",
  "Februar",
  "Mars",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

export default async function NyregistreringerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageAccess("nyregistreringer");
  const brand = getUserBrand(user);

  const params = await searchParams;
  const freshness = await getRegistrationFreshness();
  const filters = restrictFleetFilterForRole(
    {
      ...parseRegistrationsSearchParams(params),
      dataThrough: freshness.dataThrough,
    },
    getUserRole(user),
  );
  const tab = parseRegistrationsTab(params.tab);
  const customerParty = parseCustomerParty(params.party, "user");
  const excludeChannel = parseExcludeChannel(params.excludeChannel);

  const [data, savedViews] = await Promise.all([
    getRegistrationsPageData(
      filters,
      brand.makeName,
      tab,
      customerParty,
      excludeChannel,
    ),
    getReportViews("nyregistreringer"),
  ]);

  const activeMonthLabel =
    filters.month != null
      ? `${MONTH_NAMES[filters.month - 1]} ${filters.year}`
      : null;

  const makeChartTotal =
    filters.month != null
      ? (data.byMonth.find(
          (row) => Number.parseInt(row.month.slice(5, 7), 10) === filters.month,
        )?.count ?? 0)
      : data.summary.total;

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Nyregistreringer"
        description="Detaljert registreringsstatistikk for tunge lastebiler (≥ 16 t), med filtre, tabell og diagrammer."
      />

      <div className="mb-6 flex flex-col gap-3">
        <RegistrationsFiltersBar
          makes={data.makes}
          regions={brand.showDealerRegions ? data.regions : []}
          hpBuckets={data.hpBuckets}
          fuels={data.fuels}
          pabyggOptions={data.pabyggOptions}
          bodyworkOptions={data.bodyworkOptions}
          dispOptions={data.dispOptions}
          chassisOptions={data.chassisOptions}
        />
        <p className="text-sm text-muted-foreground">
          {freshness.dataThrough
            ? `Data t.o.m. ${formatIsoDateNb(freshness.dataThrough)}`
            : "Ingen registreringsdato er lastet inn ennå"}
          {freshness.syncRunning ? (
            <span className="text-xs"> · Synkroniserer nye registreringer …</span>
          ) : null}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <LoadReportViewSelect pageType="nyregistreringer" views={savedViews} />
          <ExportExcelButton
            endpoint="/api/export/registrations"
            params={registrationsExportParams(filters)}
          />
          <NyregistreringerSaveReportViewButton />
        </div>
      </div>

      <RegistrationsTabNav activeTab={tab} />
      <FilterScopeNote filters={filters} tab={tab} />

      {tab === "oversikt" ? (
        <OversiktPanel
          data={data}
          filters={filters}
          year={filters.year}
          activeMonthLabel={activeMonthLabel}
          makeChartTotal={makeChartTotal}
          showDealerRegions={brand.showDealerRegions}
        />
      ) : null}

      {tab === "region" ? (
        <RegionPanel
          filters={filters}
          focusMake={brand.makeName}
          showDealerRegions={brand.showDealerRegions}
          year={filters.year}
          canUseFleetFilter={canUseFleetRegionFilter(user)}
          canManageFleetVins={canManageFleetVins(user)}
          customerParty={customerParty}
        />
      ) : null}

      {tab === "marked" ? (
        <MarkedPanel filters={filters} focusMake={brand.makeName} />
      ) : null}

      {tab === "kjopere" ? (
        <KjoperePanel
          data={data}
          filters={filters}
          customerParty={customerParty}
          excludeChannel={excludeChannel}
        />
      ) : null}

      {tab === "kontoer" ? (
        <KontoerPanel
          filters={filters}
          focusMake={brand.makeName}
          excludeFinance={parseExcludeFinance(params.excludeFinance)}
          district={parseDistrict(params.district)}
        />
      ) : null}

      {tab === "potensial" ? (
        <PotentialPanel
          filters={filters}
          focusMake={brand.makeName}
          excludeFinance={parseExcludeFinance(params.excludeFinance)}
          district={parseDistrict(params.district)}
        />
      ) : null}

      {tab === "detaljer" ? (
        <DetaljerPanel data={data} filters={filters} />
      ) : null}
    </div>
  );
}

/** Default true (skjul finans). ?excludeFinance=0 inkluderer dem. */
function parseExcludeFinance(value: string | string[] | undefined): boolean {
  if (value === "0" || value === "false") return false;
  if (Array.isArray(value) && value.includes("0")) return false;
  return true;
}

function parseDistrict(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !POPULATION_DISTRICTS.has(raw)) return null;
  return raw;
}
