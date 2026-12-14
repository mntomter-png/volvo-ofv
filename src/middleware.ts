import { type NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Admin kjører alltid, også ved next/link-prefetch. Prefetch hopper ellers
     * over middleware, og da kan x-pathname komme fra klienten.
     */
    {
      source: "/admin/:path*",
    },
    /*
     * Match øvrige stier unntatt:
     * - _next/static, _next/image (statiske ressurser)
     * - favicon og bildefiler
     * - Netlify background/scheduled functions (cron-synk)
     * Hopp over next/link prefetch (mangler nonce-behov).
     */
    {
      source:
        "/((?!_next/static|_next/image|favicon.ico|\\.well-known/|\\.netlify/functions|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
