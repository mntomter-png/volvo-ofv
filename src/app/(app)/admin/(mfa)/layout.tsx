import { redirect } from "next/navigation";
import type { Route } from "next";

import { userHasVerifiedMfa } from "@/lib/auth/mfa";

/**
 * MFA for øvrig admin. /admin/sikkerhet ligger utenfor denne gruppen, så
 * porten ikke trenger request-sti.
 */
export default async function AdminMfaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!(await userHasVerifiedMfa())) {
    redirect("/admin/sikkerhet" as Route);
  }

  return children;
}
