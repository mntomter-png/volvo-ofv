import "server-only";

import { getSessionUser, getUserRole } from "@/lib/auth/roles";
import type { RegistrationsFilters } from "@/lib/registrations/filters";
import { restrictFleetFilterForRole } from "@/lib/registrations/fleet-filter-access";

/** Leser rollen fra den innloggede sesjonen og ignorerer Fleet-filteret ellers. */
export async function restrictFleetFilterForSession(
  filters: RegistrationsFilters,
): Promise<RegistrationsFilters> {
  const user = await getSessionUser();
  return restrictFleetFilterForRole(filters, getUserRole(user));
}
