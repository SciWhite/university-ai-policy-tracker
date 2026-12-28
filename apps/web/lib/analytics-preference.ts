import { ANALYTICS_TRAFFIC_COOKIE } from "@uapt/shared/analytics-traffic";

export const ANALYTICS_OPTOUT_KEY = "uapt.analytics.opt_out";
export const ANALYTICS_OPTOUT_COOKIE = "uapt_analytics_opt_out";
export const ANALYTICS_REGION_PATH = "/api/internal/analytics/region";
/** Sent as "off" with the site's own API calls when the browser cannot keep the cookie. */
export const ANALYTICS_OFF_HEADER = "x-uapt-analytics";
/** A tab left open while the visitor travels asks again after this long. */
const REGION_DEFAULT_TTL_MS = 5 * 60 * 1000;

/**
 * Website analytics stay off here until the visitor turns them on: EU and EEA (with the outermost regions and
 * Åland), UK (with Gibraltar and the Crown Dependencies) and Switzerland. XX and T1 are Cloudflare's codes for an
 * unknown country and Tor, so the visitor may be in one of these places. The same goes for a missing or malformed code.
 */
const DEFAULT_OFF_COUNTRIES = new Set((
  "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE " +
  "IS LI NO AX GF GP MQ RE YT MF GB GI GG JE IM CH EU XX T1"
).split(" "));

export function analyticsOffByDefault(countryCode: string | null | undefined): boolean {
  const code = countryCode?.trim().toUpperCase() ?? "";
  return !/^[A-Z][A-Z0-9]$/.test(code) || DEFAULT_OFF_COUNTRIES.has(code);
}

function cookieChoice(cookie: string | null | undefined): "on" | "off" | null {
  const value = /(?:^|;\s*)uapt_analytics_opt_out=([01])(?:;|$)/.exec(cookie ?? "")?.[1];
  return value ? (value === "1" ? "off" : "on") : null;
}

/** Server side: the visitor's own choice, else the default for the country Cloudflare reports. */
export function requestAnalyticsOptedOut(headers: Headers) {
  if (headers.get(ANALYTICS_OFF_HEADER) === "off") return true;
  const choice = cookieChoice(headers.get("cookie"));
  return choice ? choice === "off" : analyticsOffByDefault(headers.get("cf-ipcountry"));
}

function browserChoice(): "on" | "off" | null {
  if (typeof window === "undefined") return null;
  const cookie = cookieChoice(document.cookie);
  if (cookie === "off") return "off";
  try {
    const stored = window.localStorage.getItem(ANALYTICS_OPTOUT_KEY);
    const choice = stored === "1" ? "off" : stored === "0" ? "on" : null;
    if (choice) {
      // The cookie expires before browser storage does; without it the server would fall back to the regional default.
      if (cookie !== choice) writeChoiceCookie(choice);
      return choice;
    }
  } catch { /* The cookie still carries the choice. */ }
  return cookie;
}

/** The visitor turned analytics off themselves. Clarity asks for its own consent and follows only this choice. */
export function analyticsOptedOut() {
  return browserChoice() === "off";
}

/** For the site's own calls to the public API, which logs request categories unless told not to. */
export function analyticsRequestHeaders(): Record<string, string> | undefined {
  return analyticsEnabled() === false ? { [ANALYTICS_OFF_HEADER]: "off" } : undefined;
}

let regionDefault: { value: "on" | "off"; at: number } | undefined;
let regionRequest: Promise<void> | undefined;

/**
 * Whether analytics may run now; null while the regional default is unknown. Nothing may be stored on null.
 * The default is never saved in the browser, so a visitor who has moved is not judged by an earlier country.
 */
export function analyticsEnabled(): boolean | null {
  const choice = browserChoice();
  if (choice) return choice === "on";
  if (!regionDefault || Date.now() - regionDefault.at >= REGION_DEFAULT_TTL_MS) return null;
  return regionDefault.value === "on";
}

/**
 * Asks the server for the regional default when the visitor has not chosen. Any failure means off. A choice made
 * while waiting also gives false: what happened before the visitor turned analytics on is not recorded afterwards.
 */
export async function resolveAnalyticsEnabled(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const known = analyticsEnabled();
  if (known !== null) return known;
  // POST: neither Cloudflare nor nginx caches it, so one visitor's country is never served to another.
  regionRequest ??= fetch(ANALYTICS_REGION_PATH, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(5000) })
    .then(async response => (response.ok && (await response.json()).default === "on" ? "on" : "off") as "on" | "off")
    .catch(() => "off" as const)
    .then(value => {
      regionDefault = { value, at: Date.now() };
      regionRequest = undefined;
      // Identifiers left from before analytics became off by default here.
      if (value === "off" && !browserChoice()) clearAnalyticsStorage();
      window.dispatchEvent(new Event("uapt-analytics-preference"));
    });
  await regionRequest;
  return browserChoice() === null && analyticsEnabled() === true;
}

function clearAnalyticsStorage() {
  try {
    for (const storage of [window.localStorage, window.sessionStorage]) {
      for (const key of Object.keys(storage)) if (key.startsWith("uapt.analytics.") && key !== ANALYTICS_OPTOUT_KEY) storage.removeItem(key);
    }
  } catch { /* Blocked storage holds no identifiers. */ }
  if (document.cookie.includes(`${ANALYTICS_TRAFFIC_COOKIE}=`)) {
    document.cookie = `${ANALYTICS_TRAFFIC_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secureAttribute()}`;
  }
}

function secureAttribute() {
  return location.protocol === "https:" ? "; Secure" : "";
}

function writeChoiceCookie(choice: "on" | "off") {
  document.cookie = `${ANALYTICS_OPTOUT_COOKIE}=${choice === "off" ? "1" : "0"}; Path=/; Max-Age=34128000; SameSite=Lax${secureAttribute()}`;
}

export function setAnalyticsOptOut(disabled: boolean) {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(ANALYTICS_OPTOUT_KEY, disabled ? "1" : "0"); }
  catch { /* The cookie preserves the choice if browser storage is unavailable. */ }
  if (disabled) clearAnalyticsStorage();
  writeChoiceCookie(disabled ? "off" : "on");
  window.dispatchEvent(new Event("uapt-analytics-preference"));
}
