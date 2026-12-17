import { NextResponse } from "next/server";
import { readPublishedV6 } from "@/lib/policy-v6-published";

export const dynamic = "force-dynamic";

// Phase 1 of the v5.json retirement (docs/v4-v5-retirement-plan.md §3):
// announce with Deprecation (RFC 9745), Sunset (RFC 8594) and a successor link.
// The 410 Gone phase starts only after the sunset date, in a later release.
const V5_PAGES_DEPRECATED_AT = "2026-12-17T00:00:00Z";
const V5_PAGES_SUNSET_AT = "2027-02-01T00:00:00Z";
const SUCCESSOR_PATH = "/api/public/v1/policy-pages/v6.json";

const v5PagesDeprecationHeaders = {
  Deprecation: `@${Math.floor(Date.parse(V5_PAGES_DEPRECATED_AT) / 1000)}`,
  Sunset: new Date(V5_PAGES_SUNSET_AT).toUTCString(),
  Link: `<${SUCCESSOR_PATH}>; rel="successor-version"`
} as const;

export function GET() {
  const data = readPublishedV6();
  if (!data) {
    return NextResponse.json({ error: "Published V5 pages unavailable" }, {
      status: 404,
      headers: v5PagesDeprecationHeaders
    });
  }

  return NextResponse.json({
    schemaVersion: "uapt-bounded-v5-pages-v1",
    releaseId: data.releaseId,
    slugs: data.v5Slugs ?? [],
    presentation: data.v5Presentation
  }, {
    headers: { "Cache-Control": "private, no-store, no-transform", ...v5PagesDeprecationHeaders }
  });
}
