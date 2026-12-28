import { analyticsOffByDefault } from "@/lib/analytics-preference";

export const dynamic = "force-dynamic";

/** Tells the browser whether website analytics are off by default where the visitor is. Stores and logs nothing. */
export function POST(request: Request) {
  return Response.json(
    { default: analyticsOffByDefault(request.headers.get("cf-ipcountry")) ? "off" : "on" },
    { headers: { "Cache-Control": "no-store" } }
  );
}
