import type { SupabaseClient } from "@supabase/supabase-js";

import { withFocusMake } from "@/lib/brand/focus-make";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import type {
  MakeShare,
  MonthlyRegistration,
  SegmentShare,
} from "@/lib/dashboard/queries";
import {
  BODYWORK_FILTER_OPTIONS,
  BODYWORK_NULL_CODE,
  CHASSIS_FILTER_OPTIONS,
  DISP_BUCKET_FILTER_OPTIONS,
  getBodyworkFilterLabel,
  getDispBucketLabel,
  getHpBucketLabel,
  getPabyggSegmentLabel,
  getRegionLabel,
  HP_BUCKET_FILTER_OPTIONS,
  PABYGG_FILTER_OPTIONS,
  REGION_FILTER_OPTIONS,
} from "@/lib/ofv/segmentation";
import {
  buildElectricSegmentTrend,
  buildStackedMakeRows,
  type ElectricSegmentTrendSeries,
  type StackedMakeRow,
} from "@/lib/registrations/analytics";
import {
  buildCompetitorSegments,
  type CompetitorSegment,
  type MakeSegmentCount,
} from "@/lib/registrations/competitor-segments";
import { REGISTRATIONS_PAGE_SIZE } from "@/lib/registrations/constants";
import type { RegistrationsTabId } from "@/lib/registrations/tabs";
import {
  HEAVY_TRUCK_MIN_KG,
  OFV_TRANSACTION_NEW_REGISTRATION,
  type RegistrationsFilters,
} from "@/lib/registrations/filters";
import {
  comparisonPeriodLabel,
  osloDayEndExclusive,
  osloDayStart,
  previousPeriodFilters,
  type KpiYoYComparison,
} from "@/lib/kpi/yoy";
import { effectiveRegistrationDates } from "@/lib/registrations/period";
import type { CustomerParty } from "@/lib/ofv/customer-party";
import {
  customerSearchOrFilter,
  withCustomerSearch,
} from "@/lib/ofv/customer-search";
import {
  focusSharePercent,
  nationalVolumeShare,
} from "@/lib/registrations/fleet-share";
import type { FleetFilter } from "@/lib/fleet";
import { restrictFleetFilterForSession } from "@/lib/registrations/fleet-filter-access.server";

export {
  effectiveRegistrationDates,
  resolveBuyerLoyaltyPeriod,
} from "@/lib/registrations/period";

const MONTH_LABELS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "mai",
  "jun",
  "jul",
  "aug",
  "sep",
  "okt",
  "nov",
  "des",
] as const;

function formatMonthLabel(isoDate: string): string {
  const month = Number.parseInt(isoDate.slice(5, 7), 10) - 1;
  const year = isoDate.slice(0, 4);
  return `${MONTH_LABELS[month] ?? isoDate} ${year}`;
}

export interface RegistrationRow {
  registration_number: string;
  transaction_time: string;
  make_name: string | null;
  model_name: string | null;
  variant_name: string | null;
  usage_name: string | null;
  maximum_laden_mass_kg: number | null;
  sales_region: number | null;
  hp_bucket: number | null;
  fuel_name: string | null;
  pabygg_segment: string | null;
  bodywork_code: number | null;
  bodywork_name: string | null;
  primary_owner_name: string | null;
  primary_owner_postal_code: string | null;
  primary_owner_postal_district: string | null;
  primary_user_name: string | null;
  primary_user_postal_code: string | null;
  primary_user_postal_district: string | null;
}

export interface RegistrationsSummary {
  total: number;
  volvoCount: number;
  volvoShare: number;
  electricCount: number;
  electricShare: number;
  /** Sammenligning med tilsvarende periode året før (null hvis ikke tilgjengelig). */
  yoy: KpiYoYComparison | null;
}

export interface RegionShare {
  region: number;
  label: string;
  count: number;
  volvo_count: number;
}

export interface RegionOption {
  value: number;
  label: string;
}

export interface HpShare {
  bucket: number;
  label: string;
  count: number;
  volvo_count: number;
}

export interface HpOption {
  value: number;
  label: string;
}

export interface FuelShare {
  fuel: string;
  count: number;
  volvo_count: number;
}

export interface PabyggShare {
  pabygg: string;
  label: string;
  count: number;
  volvo_count: number;
}

export interface DispShare {
  bucket: number;
  label: string;
  count: number;
  volvo_count: number;
}

export interface BodyworkShare {
  bodywork: number;
  label: string;
  count: number;
  volvo_count: number;
}

export interface TopBuyerRow {
  owner_name: string;
  count: number;
  focus_count: number;
  /** Satt på region-fanen når andelen ikke er fokus / count. */
  sharePct?: number;
}

export type ElectricSegmentTrendPoint = ElectricSegmentTrendSeries;

export interface BuyerLoyaltyBucket {
  owner_count: number;
  purchase_count: number;
  focus_count: number;
  /** Alle kjøp i perioden for partene i bøtta, uten fleet-filter. */
  market_purchase_count?: number;
}

export interface BuyerLoyaltySummary {
  repeat: BuyerLoyaltyBucket;
  new: BuyerLoyaltyBucket;
  /** Eiere uten tidligere fokusmerke, men med fokusmerke-kjøp i perioden. */
  conquest: BuyerLoyaltyBucket;
}

const EMPTY_LOYALTY_BUCKET: BuyerLoyaltyBucket = {
  owner_count: 0,
  purchase_count: 0,
  focus_count: 0,
  market_purchase_count: 0,
};

function buildBuyerLoyaltySummary(
  rows: {
    buyer_type: string;
    owner_count: number;
    purchase_count: number;
    focus_count: number;
    market_purchase_count?: number | null;
  }[],
): BuyerLoyaltySummary {
  const pick = (type: string) =>
    rows.find((row) => row.buyer_type === type) ?? EMPTY_LOYALTY_BUCKET;

  const toBucket = (row: {
    owner_count: number;
    purchase_count: number;
    focus_count: number;
    market_purchase_count?: number | null;
  }): BuyerLoyaltyBucket => ({
    owner_count: row.owner_count,
    purchase_count: row.purchase_count,
    focus_count: row.focus_count,
    market_purchase_count: row.market_purchase_count ?? row.purchase_count,
  });

  return {
    repeat: toBucket(pick("repeat")),
    new: toBucket(pick("new")),
    conquest: toBucket(pick("conquest")),
  };
}

export interface RegistrationsPageData {
  filters: RegistrationsFilters;
  summary: RegistrationsSummary;
  segments: string[];
  makes: string[];
  regions: RegionOption[];
  hpBuckets: HpOption[];
  fuels: string[];
  pabyggOptions: typeof PABYGG_FILTER_OPTIONS;
  bodyworkOptions: typeof BODYWORK_FILTER_OPTIONS;
  dispOptions: typeof DISP_BUCKET_FILTER_OPTIONS;
  chassisOptions: typeof CHASSIS_FILTER_OPTIONS;
  byMonth: MonthlyRegistration[];
  byMake: MakeShare[];
  byRegion: RegionShare[];
  byHp: HpShare[];
  byFuel: FuelShare[];
  byPabygg: PabyggShare[];
  bySegment: SegmentShare[];
  byDisp: DispShare[];
  byBodywork: BodyworkShare[];
  topBuyers: TopBuyerRow[];
  buyerLoyalty: BuyerLoyaltySummary;
  rows: RegistrationRow[];
  totalRows: number;
  totalPages: number;
  error: string | null;
}

/**
 * Felles filterargumenter for reg_*-RPC-ene. Inneholder ikke `p_q`.
 * Bruk `withCustomerSearch()` på kallene som skal følge eier/bruker-søk.
 * Filteralternativene (merke- og drivstoffliste) skal ikke ha `p_q`.
 */
function buildRegistrationFilterRpcArgs(filters: RegistrationsFilters) {
  const { from: rpcFrom, to: rpcTo } = effectiveRegistrationDates(filters);
  return {
    p_year: filters.year,
    p_from: rpcFrom,
    p_to: rpcTo,
    p_segment: filters.segment,
    p_make: filters.make,
    p_region: filters.region,
    p_hp: filters.hp,
    p_fuel: filters.fuel,
    p_pabygg: filters.pabygg,
    p_bodywork: filters.bodywork,
    p_disp: filters.disp,
    p_chassis: filters.chassis,
  };
}

export interface MarkedTabData {
  competitorsBySegment: CompetitorSegment[];
  /** Etikett for samme periode i fjor, eller null når sammenligning ikke finnes. */
  comparisonLabel: string | null;
  makeCompetitionByMonth: StackedMakeRow[];
  electricTrend: ElectricSegmentTrendPoint[];
  error: string | null;
}

function makeSegmentCounts(
  rows: { pabygg: string; make_name: string; count: number }[] | null,
): MakeSegmentCount[] {
  return (rows ?? []).map((row) => ({
    pabygg: row.pabygg,
    make_name: row.make_name,
    count: row.count,
  }));
}

/** Henter diagramdata for fanen Marked & konkurranse. */
export async function getMarkedTabData(
  filters: RegistrationsFilters,
  focusMake: string,
): Promise<MarkedTabData> {
  const supabase = await createClient();
  const rpcClient = supabase as unknown as SupabaseClient<Database>;
  const filterRpcBase = buildRegistrationFilterRpcArgs(filters);
  const showCompetitors = filters.pabygg == null;
  const previousFilters = showCompetitors ? previousPeriodFilters(filters) : null;

  const competitorArgs = (source: RegistrationsFilters) =>
    withCustomerSearch(
      withFocusMake(
        {
          ...buildRegistrationFilterRpcArgs(source),
          p_month: source.month,
        },
        focusMake,
      ),
      source.search,
    );

  const [currentShareRes, previousShareRes, monthMakeRes, electricTrendRes] =
    await Promise.all([
      showCompetitors
        ? rpcClient.rpc("reg_make_share_by_pabygg", competitorArgs(filters))
        : Promise.resolve({ data: [], error: null }),
      previousFilters
        ? rpcClient.rpc(
            "reg_make_share_by_pabygg",
            competitorArgs(previousFilters),
          )
        : Promise.resolve({ data: [], error: null }),
      filters.pabygg
        ? rpcClient.rpc(
            "reg_make_share_by_month",
            withCustomerSearch(
              withFocusMake(filterRpcBase, focusMake),
              filters.search,
            ),
          )
        : Promise.resolve({ data: [], error: null }),
      rpcClient.rpc(
        "reg_electric_share_by_segment_month",
        withCustomerSearch(
          withFocusMake(filterRpcBase, focusMake),
          filters.search,
        ),
      ),
    ]);

  const error =
    currentShareRes.error?.message ??
    previousShareRes.error?.message ??
    monthMakeRes.error?.message ??
    electricTrendRes.error?.message ??
    null;

  return {
    competitorsBySegment: showCompetitors
      ? buildCompetitorSegments(
          makeSegmentCounts(currentShareRes.data),
          previousFilters ? makeSegmentCounts(previousShareRes.data) : [],
          focusMake,
        )
      : [],
    comparisonLabel: previousFilters ? comparisonPeriodLabel(filters) : null,
    makeCompetitionByMonth: buildStackedMakeRows(
      (monthMakeRes.data ?? []).map((row) => ({
        groupKey: row.month,
        groupLabel: formatMonthLabel(row.month),
        make_name: row.make_name,
        count: row.count,
      })),
      { topGroups: 12, sortGroupsBy: "key" },
    ),
    electricTrend: buildElectricSegmentTrend(
      (electricTrendRes.data ?? []).map((row) => ({
        month: row.month,
        segment: getPabyggSegmentLabel(row.segment),
        total_count: row.total_count,
        electric_count: row.electric_count,
      })),
      { formatMonth: formatMonthLabel },
    ),
    error,
  };
}

export interface DistrictShare {
  district: string;
  region: number | null;
  regionLabel: string | null;
  count: number;
  focus_count: number;
  /** Samme distrikt uten fleet-filter. Nevner for Volvo-andel i Kun Fleet. */
  market_count: number;
}

export interface RegionBenchmark {
  region: number;
  label: string;
  count: number;
  focus_count: number;
  nationalSharePct: number;
  focusSharePct: number;
}

export interface RegionTabData {
  selectedRegionLabel: string | null;
  scopedSummary: RegistrationsSummary;
  nationalTotal: number;
  nationalFocusShare: number;
  /** Andel av nasjonalt volum når region er valgt. */
  nationalSharePct: number | null;
  activeDistrictCount: number;
  topRegion: { label: string; count: number; focusSharePct: number } | null;
  byRegion: RegionBenchmark[];
  byDistrict: DistrictShare[];
  byMonth: MonthlyRegistration[];
  byMake: MakeShare[];
  topBuyers: TopBuyerRow[];
  buyerLoyalty: BuyerLoyaltySummary;
  /** Nevner for merkediagrammet. Følger måned og fleet-definisjonen. */
  makeChartTotal: number;
  error: string | null;
}

interface RegionScopeRow {
  total: number;
  focus_count: number;
  electric_count: number;
  market_total: number;
}

function readRegionScope(
  row: RegionScopeRow | undefined,
  filter: FleetFilter,
) {
  const total = row?.total ?? 0;
  const focus = row?.focus_count ?? 0;
  const electric = row?.electric_count ?? 0;
  const marketTotal = row?.market_total ?? 0;
  return {
    total,
    volvoCount: focus,
    volvoShare: focusSharePercent(filter, {
      volume: total,
      focus,
      marketVolume: marketTotal,
    }),
    electricCount: electric,
    electricShare: total > 0 ? (electric / total) * 100 : 0,
    marketTotal,
  };
}

/** Henter region/distrikt-data for Regional Sales Manager-fanen. */
export async function getRegionTabData(
  filters: RegistrationsFilters,
  focusMake: string,
  customerParty: CustomerParty = "user",
): Promise<RegionTabData> {
  filters = await restrictFleetFilterForSession(filters);
  const supabase = await createClient();
  const rpcClient = supabase as unknown as SupabaseClient<Database>;
  const filterRpcBase = buildRegistrationFilterRpcArgs(filters);
  const prevFilters = previousPeriodFilters(filters);

  const scopeArgs = (
    source: RegistrationsFilters,
    month: number | null,
    region: number | null,
  ) =>
    withCustomerSearch(
      withFocusMake(
        {
          ...buildRegistrationFilterRpcArgs(source),
          p_region: region,
          p_month: month,
          p_fleet_filter: source.fleet,
        },
        focusMake,
      ),
      source.search,
    );

  const widgetArgs = withCustomerSearch(
    withFocusMake(
      {
        ...filterRpcBase,
        p_month: filters.month,
        p_fleet_filter: filters.fleet,
      },
      focusMake,
    ),
    filters.search,
  );

  const needsSeparateNational = filters.region != null;
  const needsMonthScopedNational = filters.month != null;
  const needsWidgetScope = filters.month != null && filters.region != null;

  const [
    scopedRes,
    prevRes,
    nationalRes,
    rankNationalRes,
    widgetScopeRes,
    byRegionRes,
    byDistrictRes,
    byMonthRes,
    byMakeRes,
    topBuyersRes,
    buyerLoyaltyRes,
  ] = await Promise.all([
    rpcClient.rpc(
      "reg_region_scope_summary",
      scopeArgs(filters, null, filters.region),
    ),
    prevFilters
      ? rpcClient.rpc(
          "reg_region_scope_summary",
          scopeArgs(prevFilters, null, prevFilters.region),
        )
      : Promise.resolve({ data: null, error: null }),
    needsSeparateNational
      ? rpcClient.rpc(
          "reg_region_scope_summary",
          scopeArgs(filters, null, null),
        )
      : Promise.resolve({ data: null, error: null }),
    needsMonthScopedNational
      ? rpcClient.rpc(
          "reg_region_scope_summary",
          scopeArgs(filters, filters.month, null),
        )
      : Promise.resolve({ data: null, error: null }),
    needsWidgetScope
      ? rpcClient.rpc(
          "reg_region_scope_summary",
          scopeArgs(filters, filters.month, filters.region),
        )
      : Promise.resolve({ data: null, error: null }),
    rpcClient.rpc("reg_summary_by_region", widgetArgs),
    rpcClient.rpc("reg_summary_by_district", widgetArgs),
    rpcClient.rpc(
      "reg_region_summary_by_month",
      withCustomerSearch(
        withFocusMake(
          { ...filterRpcBase, p_fleet_filter: filters.fleet },
          focusMake,
        ),
        filters.search,
      ),
    ),
    rpcClient.rpc("reg_region_summary_by_make", widgetArgs),
    rpcClient.rpc(
      "reg_region_top_buyers",
      withCustomerSearch(
        withFocusMake(
          {
            ...filterRpcBase,
            p_month: filters.month,
            p_limit: 10,
            p_customer_party: customerParty,
            p_fleet_filter: filters.fleet,
          },
          focusMake,
        ),
        filters.search,
      ),
    ),
    rpcClient.rpc(
      "reg_region_buyer_loyalty",
      withCustomerSearch(
        withFocusMake(
          {
            ...filterRpcBase,
            p_month: filters.month,
            p_customer_party: customerParty,
            p_fleet_filter: filters.fleet,
          },
          focusMake,
        ),
        filters.search,
      ),
    ),
  ]);

  const error =
    scopedRes.error?.message ??
    prevRes.error?.message ??
    nationalRes.error?.message ??
    rankNationalRes.error?.message ??
    widgetScopeRes.error?.message ??
    byRegionRes.error?.message ??
    byDistrictRes.error?.message ??
    byMonthRes.error?.message ??
    byMakeRes.error?.message ??
    topBuyersRes.error?.message ??
    buyerLoyaltyRes.error?.message ??
    null;

  const scopedCounts = readRegionScope(scopedRes.data?.[0], filters.fleet);
  const nationalCounts = needsSeparateNational
    ? readRegionScope(nationalRes.data?.[0], filters.fleet)
    : scopedCounts;
  const rankNationalCounts = needsMonthScopedNational
    ? readRegionScope(rankNationalRes.data?.[0], filters.fleet)
    : nationalCounts;
  const widgetCounts = needsWidgetScope
    ? readRegionScope(widgetScopeRes.data?.[0], filters.fleet)
    : needsMonthScopedNational
      ? rankNationalCounts
      : scopedCounts;
  const prevCounts =
    prevFilters && prevRes.data
      ? readRegionScope(prevRes.data[0], prevFilters.fleet)
      : null;

  const scopedSummary: RegistrationsSummary = {
    total: scopedCounts.total,
    volvoCount: scopedCounts.volvoCount,
    volvoShare: scopedCounts.volvoShare,
    electricCount: scopedCounts.electricCount,
    electricShare: scopedCounts.electricShare,
    yoy:
      prevFilters && prevCounts
        ? {
            periodLabel: comparisonPeriodLabel(filters),
            total: prevCounts.total,
            volvoCount: prevCounts.volvoCount,
            volvoShare: prevCounts.volvoShare,
            electricCount: prevCounts.electricCount,
            electricShare: prevCounts.electricShare,
          }
        : null,
  };

  const rankingNationalTotal = rankNationalCounts.total;
  const byRegion = (byRegionRes.data ?? [])
    .map((row) => ({
      region: row.region,
      label: getRegionLabel(row.region),
      count: row.count,
      focus_count: row.volvo_count,
      nationalSharePct: nationalVolumeShare(row.count, rankingNationalTotal),
      focusSharePct: focusSharePercent(filters.fleet, {
        volume: row.count,
        focus: row.volvo_count,
        marketVolume: row.market_count,
      }),
    }))
    .sort((a, b) => b.count - a.count);

  const topRegion = byRegion[0]
    ? {
        label: byRegion[0].label,
        count: byRegion[0].count,
        focusSharePct: byRegion[0].focusSharePct,
      }
    : null;

  const byDistrict = (byDistrictRes.data ?? []).map((row) => ({
    district: row.district,
    region: row.region,
    regionLabel: row.region != null ? getRegionLabel(row.region) : null,
    count: row.count,
    focus_count: row.focus_count,
    market_count: row.market_count,
  }));

  const nationalSharePct =
    filters.region != null
      ? nationalVolumeShare(scopedSummary.total, nationalCounts.total)
      : null;

  return {
    selectedRegionLabel:
      filters.region != null ? getRegionLabel(filters.region) : null,
    scopedSummary,
    nationalTotal: nationalCounts.total,
    nationalFocusShare: nationalCounts.volvoShare,
    nationalSharePct,
    activeDistrictCount: byDistrict.length,
    topRegion: filters.region != null ? null : topRegion,
    byRegion,
    byDistrict,
    byMonth: (byMonthRes.data ?? []).map((row) => ({
      month: row.month,
      count: row.count,
      volvo_count: row.volvo_count,
      label: formatMonthLabel(row.month),
      focusShare: focusSharePercent(filters.fleet, {
        volume: row.count,
        focus: row.volvo_count,
        marketVolume: row.market_count,
      }),
    })),
    byMake: (byMakeRes.data ?? []).slice(0, 8),
    topBuyers: (topBuyersRes.data ?? []).map((row) => ({
      owner_name: row.owner_name,
      count: row.count,
      focus_count: row.focus_count,
      sharePct: focusSharePercent(filters.fleet, {
        volume: row.count,
        focus: row.focus_count,
        marketVolume: row.market_count,
      }),
    })),
    buyerLoyalty: buildBuyerLoyaltySummary(buyerLoyaltyRes.data ?? []),
    makeChartTotal:
      filters.fleet === "fleet" ? widgetCounts.marketTotal : widgetCounts.total,
    error,
  };
}

interface FilterableQuery<Q> {
  eq: (column: string, value: string | number) => Q;
  is: (column: string, value: null) => Q;
  gt: (column: string, value: string | number) => Q;
  gte: (column: string, value: string | number) => Q;
  lt: (column: string, value: string | number) => Q;
  ilike: (column: string, pattern: string) => Q;
  or: (filters: string) => Q;
}

/** Samme elektrisitetslogikk som reg_electric_share_by_segment_month. */
const ELECTRIC_FUEL_PATTERN = "%elektr%";

function applyRegistrationFilters<T extends FilterableQuery<T>>(
  query: T,
  filters: RegistrationsFilters,
) {
  let q = query
    .eq("transaction_type_id", OFV_TRANSACTION_NEW_REGISTRATION)
    .gte("maximum_laden_mass_kg", HEAVY_TRUCK_MIN_KG);

  const { from, to } = effectiveRegistrationDates(filters);
  if (from) {
    q = q.gte("transaction_time", osloDayStart(from));
  }
  if (to) {
    q = q.lt("transaction_time", osloDayEndExclusive(to));
  }

  if (filters.segment) {
    q = q.eq("usage_name", filters.segment);
  }
  if (filters.make) {
    q = q.eq("make_name", filters.make);
  }
  if (filters.region) {
    q = q.eq("sales_region", filters.region);
  }
  if (filters.hp) {
    q = q.eq("hp_bucket", filters.hp);
  }
  if (filters.fuel) {
    q = q.eq("fuel_name", filters.fuel);
  }
  if (filters.pabygg) {
    q = q.eq("pabygg_segment", filters.pabygg);
  }
  if (filters.bodywork != null) {
    q =
      filters.bodywork === BODYWORK_NULL_CODE
        ? q.is("bodywork_code", null)
        : q.eq("bodywork_code", filters.bodywork);
  }
  if (filters.disp != null) {
    q =
      filters.disp === 0
        ? q.is("disp_bucket", null)
        : q.eq("disp_bucket", filters.disp);
  }
  if (filters.chassis) {
    q = q.eq("trekker_jevnlast", filters.chassis);
  }
  if (filters.search) {
    q = q.or(customerSearchOrFilter(filters.search));
  }
  return q;
}

function filteredRegistrationArgs(filters: RegistrationsFilters) {
  const { from, to } = effectiveRegistrationDates(filters);
  return {
    p_from: from,
    p_to: to,
    p_segment: filters.segment,
    p_make: filters.make,
    p_region: filters.region,
    p_hp: filters.hp,
    p_fuel: filters.fuel,
    p_pabygg: filters.pabygg,
    p_bodywork: filters.bodywork,
    p_disp: filters.disp,
    p_chassis: filters.chassis,
    p_q: filters.search,
    p_fleet_filter: filters.fleet,
  };
}

function asCount(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

async function fetchFilteredRegistrationCount(
  rpcClient: SupabaseClient<Database>,
  filters: RegistrationsFilters,
): Promise<{ count: number; error: { message: string } | null }> {
  const { data, error } = await rpcClient.rpc(
    "reg_filtered_count",
    filteredRegistrationArgs(filters),
  );
  return { count: asCount(data), error };
}

async function fetchFilteredRegistrationPage(
  rpcClient: SupabaseClient<Database>,
  filters: RegistrationsFilters,
  offset: number,
  limit: number,
): Promise<{ data: RegistrationRow[]; error: { message: string } | null }> {
  const { data, error } = await rpcClient.rpc("reg_filtered_page", {
    ...filteredRegistrationArgs(filters),
    p_limit: limit,
    p_offset: offset,
  });
  return { data: data ?? [], error };
}

async function fetchRegistrationsSummary(
  supabase: Awaited<ReturnType<typeof createClient>>,
  filters: RegistrationsFilters,
  focusMake: string,
): Promise<
  Pick<
    RegistrationsSummary,
    "total" | "volvoCount" | "volvoShare" | "electricCount" | "electricShare"
  >
> {
  const [countRes, volvoCountRes, electricCountRes] = await Promise.all([
    applyRegistrationFilters(
      supabase.from("registrations").select("*", { count: "exact", head: true }),
      filters,
    ),
    applyRegistrationFilters(
      supabase
        .from("registrations")
        .select("*", { count: "exact", head: true })
        .eq("make_name", focusMake),
      filters,
    ),
    applyRegistrationFilters(
      supabase
        .from("registrations")
        .select("*", { count: "exact", head: true })
        .ilike("fuel_name", ELECTRIC_FUEL_PATTERN),
      filters,
    ),
  ]);

  const total = countRes.count ?? 0;
  const volvoCount = volvoCountRes.count ?? 0;
  const electricCount = electricCountRes.count ?? 0;

  return {
    total,
    volvoCount,
    volvoShare: total > 0 ? (volvoCount / total) * 100 : 0,
    electricCount,
    electricShare: total > 0 ? (electricCount / total) * 100 : 0,
  };
}

export async function getRegistrationsPageData(
  filters: RegistrationsFilters,
  focusMake = "Volvo",
  tab: RegistrationsTabId = "oversikt",
  customerParty: CustomerParty = "user",
  excludeChannel = true,
): Promise<RegistrationsPageData> {
  filters = await restrictFleetFilterForSession(filters);
  const supabase = await createClient();
  const rpcClient = supabase as unknown as SupabaseClient<Database>;

  const loadOverview = tab === "oversikt";
  const loadKjopere = tab === "kjopere";
  const loadDetaljer = tab === "detaljer";
  const loadCounts = loadOverview;

  const prevFilters = previousPeriodFilters(filters);
  const filterRpcBase = buildRegistrationFilterRpcArgs(filters);
  const { from: rpcFrom, to: rpcTo } = effectiveRegistrationDates(filters);

  const countQuery = applyRegistrationFilters(
    supabase.from("registrations").select("*", { count: "exact", head: true }),
    filters,
  );
  const volvoCountQuery = applyRegistrationFilters(
    supabase
      .from("registrations")
      .select("*", { count: "exact", head: true })
      .eq("make_name", focusMake),
    filters,
  );
  const electricCountQuery = applyRegistrationFilters(
    supabase
      .from("registrations")
      .select("*", { count: "exact", head: true })
      .ilike("fuel_name", ELECTRIC_FUEL_PATTERN),
    filters,
  );

  const offset = (filters.page - 1) * REGISTRATIONS_PAGE_SIZE;
  const detailCountQuery = loadDetaljer
    ? fetchFilteredRegistrationCount(rpcClient, filters)
    : Promise.resolve({ count: 0, error: null });
  const rowsQuery = loadDetaljer
    ? fetchFilteredRegistrationPage(
        rpcClient,
        filters,
        offset,
        REGISTRATIONS_PAGE_SIZE,
      )
    : Promise.resolve({ data: [] as RegistrationRow[], error: null });

  const [
    makesRes,
    fuelsRes,
    byFuelRes,
    countRes,
    volvoCountRes,
    electricCountRes,
    prevSummaryRes,
    rowsRes,
    monthlyRes,
    byMakeRes,
    byRegionRes,
    byHpRes,
    byPabyggRes,
    bySegmentRes,
    byDispRes,
    byBodyworkRes,
    topBuyersRes,
    buyerLoyaltyRes,
  ] = await Promise.all([
    rpcClient.rpc("reg_summary_by_make", {
      p_year: filters.year,
      p_segment: filters.segment,
      p_make: null,
      p_from: rpcFrom,
      p_to: rpcTo,
      p_bodywork: filters.bodywork,
    }),
    // Drivstoff-alternativene i filteret skal vise hele utvalget, ikke bare
    // drivstoffene den søkte kunden har – derfor uten p_q.
    rpcClient.rpc(
      "reg_summary_by_fuel",
      withFocusMake(
        {
          ...filterRpcBase,
          p_month: filters.month,
        },
        focusMake,
      ),
    ),
    loadOverview
      ? rpcClient.rpc(
          "reg_summary_by_fuel",
          withCustomerSearch(
            withFocusMake(
              { ...filterRpcBase, p_month: filters.month },
              focusMake,
            ),
            filters.search,
          ),
        )
      : Promise.resolve({ data: [], error: null }),
    loadCounts
      ? countQuery
      : loadDetaljer
        ? detailCountQuery
        : Promise.resolve({ count: 0, error: null }),
    loadCounts ? volvoCountQuery : Promise.resolve({ count: 0, error: null }),
    loadCounts
      ? electricCountQuery
      : Promise.resolve({ count: 0, error: null }),
    loadOverview && prevFilters
      ? fetchRegistrationsSummary(supabase, prevFilters, focusMake)
      : Promise.resolve(null),
    rowsQuery,
    loadOverview
      ? rpcClient.rpc(
          "reg_summary_by_month",
          withCustomerSearch(
            withFocusMake(filterRpcBase, focusMake),
            filters.search,
          ),
        )
      : Promise.resolve({ data: [], error: null }),
    loadOverview
      ? rpcClient.rpc(
          "reg_summary_by_make",
          withCustomerSearch(
            { ...filterRpcBase, p_month: filters.month },
            filters.search,
          ),
        )
      : Promise.resolve({ data: [], error: null }),
    loadOverview
      ? rpcClient.rpc(
          "reg_summary_by_region",
          withCustomerSearch(
            withFocusMake(
              { ...filterRpcBase, p_month: filters.month },
              focusMake,
            ),
            filters.search,
          ),
        )
      : Promise.resolve({ data: [], error: null }),
    loadOverview
      ? rpcClient.rpc(
          "reg_summary_by_hp",
          withCustomerSearch(
            withFocusMake(
              { ...filterRpcBase, p_month: filters.month },
              focusMake,
            ),
            filters.search,
          ),
        )
      : Promise.resolve({ data: [], error: null }),
    loadOverview
      ? rpcClient.rpc(
          "reg_summary_by_pabygg",
          withCustomerSearch(
            withFocusMake(
              { ...filterRpcBase, p_month: filters.month },
              focusMake,
            ),
            filters.search,
          ),
        )
      : Promise.resolve({ data: [], error: null }),
    loadOverview
      ? rpcClient.rpc(
          "reg_summary_by_segment",
          withCustomerSearch(
            withFocusMake(
              { ...filterRpcBase, p_month: filters.month },
              focusMake,
            ),
            filters.search,
          ),
        )
      : Promise.resolve({ data: [], error: null }),
    loadOverview
      ? rpcClient.rpc(
          "reg_summary_by_disp",
          withCustomerSearch(
            withFocusMake(
              { ...filterRpcBase, p_month: filters.month },
              focusMake,
            ),
            filters.search,
          ),
        )
      : Promise.resolve({ data: [], error: null }),
    loadOverview
      ? rpcClient.rpc(
          "reg_summary_by_bodywork",
          withCustomerSearch(
            withFocusMake(
              { ...filterRpcBase, p_month: filters.month },
              focusMake,
            ),
            filters.search,
          ),
        )
      : Promise.resolve({ data: [], error: null }),
    loadKjopere
      ? rpcClient.rpc(
          "reg_top_buyers",
          withCustomerSearch(
            withFocusMake(
              {
                ...filterRpcBase,
                p_month: filters.month,
                p_limit: 15,
                p_customer_party: customerParty,
                p_exclude_channel: excludeChannel,
              },
              focusMake,
            ),
            filters.search,
          ),
        )
      : Promise.resolve({ data: [], error: null }),
    loadKjopere
      ? rpcClient.rpc(
          "reg_buyer_loyalty",
          withCustomerSearch(
            withFocusMake(
              {
                ...filterRpcBase,
                p_month: filters.month,
                p_customer_party: customerParty,
              },
              focusMake,
            ),
            filters.search,
          ),
        )
      : Promise.resolve({ data: [], error: null }),
  ]);

  const totalRows = countRes.count ?? 0;
  const volvoCount = volvoCountRes.count ?? 0;
  const electricCount = electricCountRes.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalRows / REGISTRATIONS_PAGE_SIZE));

  const yoy =
    loadOverview && prevFilters && prevSummaryRes
      ? {
          periodLabel: comparisonPeriodLabel(filters),
          total: prevSummaryRes.total,
          volvoCount: prevSummaryRes.volvoCount,
          volvoShare: prevSummaryRes.volvoShare,
          electricCount: prevSummaryRes.electricCount,
          electricShare: prevSummaryRes.electricShare,
        }
      : null;

  const error =
    byMakeRes.error?.message ??
    byRegionRes.error?.message ??
    byHpRes.error?.message ??
    byPabyggRes.error?.message ??
    bySegmentRes.error?.message ??
    byDispRes.error?.message ??
    byBodyworkRes.error?.message ??
    monthlyRes.error?.message ??
    makesRes.error?.message ??
    fuelsRes.error?.message ??
    byFuelRes.error?.message ??
    topBuyersRes.error?.message ??
    buyerLoyaltyRes.error?.message ??
    rowsRes.error?.message ??
    countRes.error?.message ??
    null;

  return {
    filters,
    summary: {
      total: totalRows,
      volvoCount,
      volvoShare: totalRows > 0 ? (volvoCount / totalRows) * 100 : 0,
      electricCount,
      electricShare: totalRows > 0 ? (electricCount / totalRows) * 100 : 0,
      yoy,
    },
    segments: [],
    makes: (makesRes.data ?? []).map((row) => row.make_name),
    regions: REGION_FILTER_OPTIONS,
    hpBuckets: HP_BUCKET_FILTER_OPTIONS,
    fuels: (fuelsRes.data ?? []).map((row) => row.fuel),
    pabyggOptions: PABYGG_FILTER_OPTIONS,
    bodyworkOptions: BODYWORK_FILTER_OPTIONS,
    dispOptions: DISP_BUCKET_FILTER_OPTIONS,
    chassisOptions: CHASSIS_FILTER_OPTIONS,
    byMonth: (monthlyRes.data ?? []).map((row) => ({
      month: row.month,
      count: row.count,
      volvo_count: row.volvo_count,
      label: formatMonthLabel(row.month),
    })),
    byMake: (byMakeRes.data ?? []).slice(0, 10),
    byRegion: (byRegionRes.data ?? []).map((row) => ({
      region: row.region,
      label: getRegionLabel(row.region),
      count: row.count,
      volvo_count: row.volvo_count,
    })),
    byHp: (byHpRes.data ?? []).map((row) => ({
      bucket: row.bucket,
      label: getHpBucketLabel(row.bucket),
      count: row.count,
      volvo_count: row.volvo_count,
    })),
    byFuel: (byFuelRes.data ?? []).map((row) => ({
      fuel: row.fuel,
      count: row.count,
      volvo_count: row.volvo_count,
    })),
    byPabygg: (byPabyggRes.data ?? []).map((row) => ({
      pabygg: row.pabygg,
      label: getPabyggSegmentLabel(row.pabygg),
      count: row.count,
      volvo_count: row.volvo_count,
    })),
    bySegment: (bySegmentRes.data ?? []).map((row) => ({
      segment: row.segment,
      count: row.count,
      volvo_count: row.volvo_count,
    })),
    byDisp: (byDispRes.data ?? []).map((row) => ({
      bucket: row.bucket,
      label: getDispBucketLabel(row.bucket),
      count: row.count,
      volvo_count: row.volvo_count,
    })),
    byBodywork: (byBodyworkRes.data ?? []).map((row) => ({
      bodywork: row.bodywork_code,
      label: getBodyworkFilterLabel(row.bodywork_code),
      count: row.count,
      volvo_count: row.volvo_count,
    })),
    topBuyers: (topBuyersRes.data ?? []).map((row) => ({
      owner_name: row.owner_name,
      count: row.count,
      focus_count: row.focus_count,
    })),
    buyerLoyalty: buildBuyerLoyaltySummary(buyerLoyaltyRes.data ?? []),
    rows: rowsRes.data ?? [],
    totalRows,
    totalPages,
    error,
  };
}

export const REGISTRATIONS_EXPORT_MAX_ROWS = 50000;

const EXPORT_BATCH_SIZE = 1000;

export async function getAllRegistrationsForExport(
  filters: RegistrationsFilters,
): Promise<{ rows: RegistrationRow[]; truncated: boolean }> {
  filters = await restrictFleetFilterForSession(filters);
  const supabase = await createClient();
  const all: RegistrationRow[] = [];
  let truncated = false;

  const rpcClient = supabase as unknown as SupabaseClient<Database>;

  for (
    let offset = 0;
    offset < REGISTRATIONS_EXPORT_MAX_ROWS;
    offset += EXPORT_BATCH_SIZE
  ) {
    const { data, error } = await fetchFilteredRegistrationPage(
      rpcClient,
      filters,
      offset,
      EXPORT_BATCH_SIZE,
    );
    if (error) throw new Error(error.message);

    const batch = data;
    all.push(...batch);

    if (batch.length < EXPORT_BATCH_SIZE) break;
    if (all.length >= REGISTRATIONS_EXPORT_MAX_ROWS) {
      truncated = true;
      break;
    }
  }

  return { rows: all, truncated };
}
