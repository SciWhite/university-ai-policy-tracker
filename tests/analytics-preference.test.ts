import { test } from "node:test";
import assert from "node:assert/strict";
import { requestAnalyticsOptedOut, setAnalyticsOptOut, ANALYTICS_OPTOUT_KEY } from "../apps/web/lib/analytics-preference";
test("server honors only the exact analytics opt-out cookie", () => {
  assert.equal(requestAnalyticsOptedOut(new Headers({cookie:"theme=dark; uapt_analytics_opt_out=1"})),true);
  assert.equal(requestAnalyticsOptedOut(new Headers({cookie:"uapt_analytics_opt_out=0"})),false);
  assert.equal(requestAnalyticsOptedOut(new Headers({cookie:"not_uapt_analytics_opt_out=1","cf-ipcountry":"CA"})),false);
});
test("opting out clears analytics identifiers but preserves preference and other settings", () => {
  const local: { [key: string]: unknown } = { "uapt.analytics.visitor_id":"visitor", "uapt.analytics.session_state":"session", "uapt.analytics.landing_context":"landing", "theme":"dark" };
  const session: { [key:string]:unknown } = { "uapt.analytics.session_id":"legacy", "language":"zh" };
  for(const storage of [local,session]) {
    Object.defineProperty(storage,"setItem",{value:(k:string,v:string)=>{storage[k]=v;}});
    Object.defineProperty(storage,"removeItem",{value:(k:string)=>{delete storage[k];}});
  }
  const previous = { window:globalThis.window, document:globalThis.document, location:globalThis.location };
  try {
    Object.assign(globalThis,{window:{localStorage:local,sessionStorage:session,dispatchEvent:()=>{}},document:{cookie:""},location:{protocol:"https:"}});
    setAnalyticsOptOut(true);
    assert.deepEqual(Object.keys(local).sort(),["theme",ANALYTICS_OPTOUT_KEY].sort());
    assert.deepEqual(Object.keys(session),["language"]);
    assert.ok(document.cookie.includes("uapt_analytics_opt_out=1"));assert.ok(document.cookie.includes("Secure"));
    setAnalyticsOptOut(false);assert.equal(local[ANALYTICS_OPTOUT_KEY],"0");
  } finally { Object.assign(globalThis,previous); }
});

test("server: the visitor's choice wins, else European and unknown countries are off", () => {
  const off = (country: string | null, cookie = "") => requestAnalyticsOptedOut(new Headers({ cookie, ...(country ? { "cf-ipcountry": country } : {}) }));
  for (const country of ["DE", "fr", "IE", "NO", "IS", "LI", "GB", "CH", "RE", "XX", "T1"]) {
    assert.equal(off(country), true, country);
    assert.equal(off(country, "uapt_analytics_opt_out=0"), false, `${country} opted in`);
  }
  for (const country of ["CA", "US", "CN", "AU"]) assert.equal(off(country), false, country);
  for (const country of [null, " ", "D", "unknown", "??"]) assert.equal(off(country), true, String(country));
  assert.equal(off("CA", "uapt_analytics_opt_out=1"), true);
  assert.equal(requestAnalyticsOptedOut(new Headers({ "cf-ipcountry": "CA", "x-uapt-analytics": "off" })), true);
});

/** Loads a fresh copy of the client modules in a fake browser and returns what a page view stored and sent. */
async function visit(answer: "on" | "off" | "error", stored: Record<string, string> = {}, { search = "", cookie = "", during }: { search?: string; cookie?: string; during?: (m: typeof import("../apps/web/lib/analytics-preference")) => void } = {}, then?: (m: typeof import("../apps/web/lib/analytics-preference")) => void) {
  const storage = (initial: Record<string, string>) => {
    const target: Record<string, any> = { ...initial };
    const method = (name: string, value: unknown) => Object.defineProperty(target, name, { value });
    method("getItem", (k: string) => (Object.hasOwn(target, k) ? target[k] : null));
    method("setItem", (k: string, v: string) => { target[k] = v; });
    method("removeItem", (k: string) => { delete target[k]; });
    return target;
  };
  const events = new EventTarget(), sent: any[] = [], requests: string[] = [];
  const local = storage(stored), session = storage({}), location = { protocol: "https:", pathname: "/about", search, hostname: "eduaipolicy.org" };
  const fakes: Record<string, unknown> = {
    location, document: { cookie, referrer: "" },
    window: Object.assign(events, { localStorage: local, sessionStorage: session, location }),
    navigator: { sendBeacon: (_url: string, body: Blob) => { sent.push(body); return true; } },
    fetch: async (url: string, init: RequestInit) => {
      requests.push(`${init.method} ${url}`);
      if (answer === "error") throw new Error("blocked");
      return Response.json({ default: answer });
    }
  };
  const previous = Object.keys(fakes).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  try {
    for (const [key, value] of Object.entries(fakes)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    const paths = ["../apps/web/lib/analytics-preference", "../apps/web/lib/analytics-client"].map(path => require.resolve(path));
    for (const path of paths) delete require.cache[path];
    const preference = require(paths[0]), client = require(paths[1]);
    client.trackPageView();
    const beforeAnswer = [...Object.keys(local), ...Object.keys(session)];
    during?.(preference);
    await new Promise(resolve => setTimeout(resolve, 5));
    then?.(preference);
    if (then) { client.trackPageView(); await new Promise(resolve => setTimeout(resolve, 5)); }
    return { local, session, sent: sent.length, requests, beforeAnswer, cookie: (globalThis.document as Document).cookie };
  } finally {
    for (const [key, descriptor] of previous) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete (globalThis as any)[key];
  }
}
const VISITOR = "uapt.analytics.visitor_id";

test("browser: nothing is stored or sent before the region is known, or at all where the default is off", async () => {
  for (const answer of ["off", "error"] as const) {
    const result = await visit(answer);
    assert.deepEqual(result.requests, ["POST /api/internal/analytics/region"]);
    assert.deepEqual(result.beforeAnswer, []);
    assert.deepEqual([Object.keys(result.local), Object.keys(result.session), result.sent], [[], [], 0], answer);
  }
  const elsewhere = await visit("on");
  assert.deepEqual(elsewhere.beforeAnswer, []);
  assert.ok(elsewhere.local[VISITOR]);
  assert.equal(elsewhere.sent, 1);
});

test("browser: identifiers from before the change are removed, and an explicit choice needs no region request", async () => {
  const old = await visit("off", { [VISITOR]: "old", theme: "dark" });
  assert.deepEqual(Object.keys(old.local), ["theme"]);
  const chosen = await visit("off", { [ANALYTICS_OPTOUT_KEY]: "0" });
  assert.deepEqual([chosen.requests, chosen.sent], [[], 1]);
  const refused = await visit("on", { [ANALYTICS_OPTOUT_KEY]: "1" });
  assert.deepEqual([refused.requests, refused.sent], [[], 0]);
  const turnedOn = await visit("off", {}, {}, m => m.setAnalyticsOptOut(false));
  assert.ok(turnedOn.local[VISITOR]);
  assert.equal(turnedOn.sent, 1);
});

test("browser: the regional default is never saved, so each page load asks again", async () => {
  const first = await visit("on");
  assert.ok(![...Object.keys(first.local), ...Object.keys(first.session)].some(key => key.includes("region")));
  const moved = await visit("off", { ...first.local });
  assert.deepEqual([moved.requests.length, Object.keys(moved.local), moved.sent], [1, [], 0]);
});

test("browser: a visit made before the visitor turned analytics on is not recorded afterwards", async () => {
  for (const answer of ["on", "off"] as const) {
    const result = await visit(answer, {}, { during: m => m.setAnalyticsOptOut(false) });
    assert.equal(result.sent, 0, answer);
    assert.equal(result.local[VISITOR], undefined);
  }
});

test("browser: an expired choice cookie is restored from browser storage", async () => {
  assert.match((await visit("on", { [ANALYTICS_OPTOUT_KEY]: "1" })).cookie, /uapt_analytics_opt_out=1; .*Max-Age=34128000/);
  assert.match((await visit("off", { [ANALYTICS_OPTOUT_KEY]: "0" })).cookie, /uapt_analytics_opt_out=0/);
});

test("browser: the owner test marker is set only while analytics are on and removed when they are off", async () => {
  assert.match((await visit("on", {}, { search: "?uapt_test=owner" })).cookie, /uapt_traffic_kind=owner_test/);
  assert.equal((await visit("off", {}, { search: "?uapt_test=owner" })).cookie, "");
  assert.match((await visit("off", {}, { cookie: "uapt_traffic_kind=owner_test" })).cookie, /uapt_traffic_kind=; .*Max-Age=0/);
});
