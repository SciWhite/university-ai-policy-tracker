/** These markers describe traffic and do not grant access. */
export type AnalyticsTrafficKind = "qa" | "internal" | "monitor" | "release_check" | "owner_test" | "unclassified";

export const ANALYTICS_TRAFFIC_COOKIE = "uapt_traffic_kind";
export const ANALYTICS_TEST_PARAM = "uapt_test";

export function normalizeTrafficKind(value: unknown): AnalyticsTrafficKind {
  switch (value) {
    case "qa":
    case "internal":
    case "monitor":
    case "release_check":
    case "owner_test":
      return value;
    default:
      return "unclassified";
  }
}

export function cookieTrafficKind(cookie: string): AnalyticsTrafficKind {
  return normalizeTrafficKind(/(?:^|;\s*)uapt_traffic_kind=([^;]*)/.exec(cookie)?.[1]);
}

export function requestTrafficKind(headers: Headers, testMode?: string | null): AnalyticsTrafficKind {
  const ua = headers.get("user-agent") ?? "";
  if (/\bUAPT-(?:MCP-Readback|Program-Release|Content-Release|Release-Smoke)\//i.test(ua)) return "release_check";
  const explicit = normalizeTrafficKind(headers.get("x-uapt-traffic-kind"));
  if (explicit !== "unclassified") return explicit;
  if (/UAPT-Monitor\//i.test(ua)) return "monitor";
  if (/UAPT-QA\//i.test(ua)) return "qa";
  if (testMode === "owner") return "owner_test";
  return cookieTrafficKind(headers.get("cookie") ?? "");
}
