import {
  roleCanUseFleetRegionFilter,
  type Role,
} from "@/lib/auth/role-config";
import type { RegistrationsFilters } from "@/lib/registrations/filters";

/**
 * Fleet-filteret er bare gyldig for leder/super. Andre roller, ukjent rolle
 * og manglende sesjon får `fleet: "all"` — samme utvalg som uten parameter.
 * Rollen skal komme fra JWT `app_metadata.role`, ikke fra klientinput.
 */
export function restrictFleetFilterForRole(
  filters: RegistrationsFilters,
  role: Role | null | undefined,
): RegistrationsFilters {
  if (roleCanUseFleetRegionFilter(role) || filters.fleet === "all") {
    return filters;
  }
  return { ...filters, fleet: "all" };
}
