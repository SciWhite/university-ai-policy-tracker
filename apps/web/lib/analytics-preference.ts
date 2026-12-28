export const ANALYTICS_OPTOUT_KEY = "uapt.analytics.opt_out";
export const ANALYTICS_OPTOUT_COOKIE = "uapt_analytics_opt_out";
export const ANALYTICS_REGION_PATH = "/api/internal/analytics/region";
const REGION_DEFAULT_KEY = "uapt.analytics.region_default";

/**
 * Website analytics stay off here until the visitor turns them on: EU and EEA (with the outermost regions and
 * Åland), UK (with Gibraltar and the Crown Dependencies) and Switzerland. XX and T1 are Cloudflare's codes for an
 * unknown country and Tor, so the visitor may be in one of these places.
 */
const DEFAULT_OFF_COUNTRIES = new Set((
  "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE " +
  "IS LI NO AX GF GP MQ RE YT MF GB GI GG JE IM CH EU XX T1"
).split(" "));

export function analyticsOffByDefault(countryCode: string | null | undefined): boolean {
  return DEFAULT_OFF_COUNTRIES.has(countryCode?.trim().toUpperCase() ?? "");
}

function cookieChoice(cookie: string | null | undefined): "on" | "off" | null {
  const value = /(?:^|;\s*)uapt_analytics_opt_out=([01])(?:;|$)/.exec(cookie ?? "")?.[1];
  return value ? (value === "1" ? "off" : "on") : null;
}

/** Server side: the visitor's own choice, else the default for the country Cloudflare reports. */
export function requestAnalyticsOptedOut(headers: Headers) {
  const choice = cookieChoice(headers.get("cookie"));
  return choice ? choice === "off" : analyticsOffByDefault(headers.get("cf-ipcountry"));
}

function browserChoice(): "on" | "off" | null {
  if (typeof window === "undefined") return null;
  const cookie = cookieChoice(document.cookie);
  if (cookie === "off") return "off";
  try {
    const stored = window.localStorage.getItem(ANALYTICS_OPTOUT_KEY);
    if (stored === "1") return "off";
    if (stored === "0") return "on";
  } catch { /* The cookie still carries the choice. */ }
  return cookie;
}

/** The visitor turned analytics off themselves. Clarity asks for its own consent and follows only this choice. */
export function analyticsOptedOut() {
  return browserChoice() === "off";
}

let regionDefault: "on" | "off" | undefined;
let regionRequest: Promise<void> | undefined;

/** Whether analytics may run now; null while the regional default is unknown. Nothing may be stored on null. */
export function analyticsEnabled(): boolean | null {
  const choice = browserChoice();
  if (choice) return choice === "on";
  if (!regionDefault) {
    try { if (window.sessionStorage.getItem(REGION_DEFAULT_KEY) === "on") regionDefault = "on"; } catch { /* Ask the server. */ }
  }
  return regionDefault ? regionDefault === "on" : null;
}

/** Asks the server for the regional default when the visitor has not chosen. Any failure means off. */
export async function resolveAnalyticsEnabled(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (analyticsEnabled() === null) {
    // POST: neither Cloudflare nor nginx caches it, so one visitor's country is never served to another.
    regionRequest ??= fetch(ANALYTICS_REGION_PATH, { method: "POST", cache: "no-store" })
      .then(async response => { regionDefault = response.ok && (await response.json()).default === "on" ? "on" : "off"; })
      .catch(() => { regionDefault = "off"; })
      .then(() => {
        regionRequest = undefined;
        if (regionDefault === "on") {
          try { window.sessionStorage.setItem(REGION_DEFAULT_KEY, "on"); } catch { /* Asked again on the next load. */ }
        } else if (!browserChoice()) {
          // Identifiers left from before analytics became off by default here.
          clearAnalyticsStorage();
        }
        window.dispatchEvent(new Event("uapt-analytics-preference"));
      });
    await regionRequest;
  }
  return analyticsEnabled() === true;
}

function clearAnalyticsStorage() {
  try {
    for (const storage of [window.localStorage, window.sessionStorage]) {
      for (const key of Object.keys(storage)) if (key.startsWith("uapt.analytics.") && key !== ANALYTICS_OPTOUT_KEY) storage.removeItem(key);
    }
  } catch { /* Blocked storage holds no identifiers. */ }
}

export function setAnalyticsOptOut(disabled: boolean) {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(ANALYTICS_OPTOUT_KEY, disabled ? "1" : "0"); }
  catch { /* The cookie preserves the choice if browser storage is unavailable. */ }
  if (disabled) clearAnalyticsStorage();
  document.cookie = `${ANALYTICS_OPTOUT_COOKIE}=${disabled ? "1" : "0"}; Path=/; Max-Age=34128000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  window.dispatchEvent(new Event("uapt-analytics-preference"));
}
