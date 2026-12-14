import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { proxy } from "../apps/web/proxy";
import { READING_LOCALES } from "../apps/web/lib/language-catalog";
import { getReadingLocaleFromPathname, localizeHref, normalizeLocale, readingLocaleForLink } from "../apps/web/lib/i18n";
import { localizeSurfaceMetadata } from "../apps/web/lib/surface-localization";

test("all reading locale routes bypass private analytics auth without weakening analytics protection", () => {
  const keys = ["NODE_ENV", "NEXT_PUBLIC_MULTILINGUAL_PHASE_TWO", "INTERNAL_ANALYTICS_PASSWORD", "INGESTION_TOKEN"] as const;
  const before = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    process.env.NODE_ENV = "production";
    process.env.NEXT_PUBLIC_MULTILINGUAL_PHASE_TWO = "1";
    process.env.INTERNAL_ANALYTICS_PASSWORD = "test-only-secret-0123456789abcdef";
    delete process.env.INGESTION_TOKEN;
    for (const locale of READING_LOCALES) {
      const response = proxy(new NextRequest(`http://localhost/${locale}/universities/ucl`));
      assert.equal(response?.headers.get("x-middleware-next"), "1", `${locale} public route must bypass analytics authentication`);
    }
    assert.equal(proxy(new NextRequest("http://localhost/internal/analytics"))?.status, 401);
    assert.equal(proxy(new NextRequest("http://localhost/api/internal/analytics/dashboard"))?.status, 401);
    process.env.NEXT_PUBLIC_MULTILINGUAL_PHASE_TWO = "0";
    assert.equal(proxy(new NextRequest("http://localhost/zh/tools"))?.status, 404);
    // A UI-only locale is not a URL any more: 301 to the English page (apps/web/lib/content-locales.ts).
    assert.equal(proxy(new NextRequest("http://localhost/ja/tools"))?.status, 301);
  } finally {
    for (const key of keys) before[key] === undefined ? delete process.env[key] : process.env[key] = before[key];
  }
});

test("private analytics failure tracking stays bounded under many client keys", () => {
  const keys = ["NODE_ENV", "INTERNAL_ANALYTICS_PASSWORD", "INGESTION_TOKEN"] as const;
  const before = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const attempt = (ip: string) => proxy(new NextRequest("http://localhost/internal/analytics", { headers: { "x-forwarded-for": ip } }))?.status;
  try {
    process.env.NODE_ENV = "production";
    process.env.INTERNAL_ANALYTICS_PASSWORD = "test-only-secret-0123456789abcdef";
    delete process.env.INGESTION_TOKEN;
    for (let i = 0; i < 5; i++) assert.equal(attempt("198.51.100.7"), 401);
    assert.equal(attempt("198.51.100.7"), 429);
    // Fresh keys inside the lockout window evict the oldest entry rather than growing without limit.
    for (let i = 0; i < 1024; i++) assert.equal(attempt(`10.${i >> 8}.${i & 255}.1`), 401);
    assert.equal(attempt("198.51.100.7"), 401);
    assert.equal(attempt("10.3.255.1"), 401);
  } finally {
    for (const key of keys) before[key] === undefined ? delete process.env[key] : process.env[key] = before[key];
  }
});

test("private analytics never accepts an empty password in production", () => {
  const keys = ["NODE_ENV", "INTERNAL_ANALYTICS_PASSWORD", "INGESTION_TOKEN"] as const;
  const before = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const basic = (password: string) => ({ authorization: `Basic ${btoa(`uapt:${password}`)}`, "x-real-ip": "203.0.113.9" });
  const status = (path: string, headers?: Record<string, string>) => proxy(new NextRequest(`http://localhost${path}`, { headers }))?.status;
  try {
    process.env.NODE_ENV = "production";
    // Neither variable set, or both blank: the dashboard and its API fail closed.
    for (const [password, ingestion] of [[undefined, undefined], ["", undefined], ["   ", ""], ["", "  "]] as const) {
      password === undefined ? delete process.env.INTERNAL_ANALYTICS_PASSWORD : process.env.INTERNAL_ANALYTICS_PASSWORD = password;
      ingestion === undefined ? delete process.env.INGESTION_TOKEN : process.env.INGESTION_TOKEN = ingestion;
      assert.equal(status("/internal/analytics", basic("")), 404);
      assert.equal(status("/api/internal/analytics/dashboard", basic("")), 404);
    }
    // INGESTION_TOKEN is never the dashboard password, even when the dashboard's own is blank.
    const ingestion = "test-only-ingestion-0123456789abcdef";
    for (const password of [undefined, " "]) {
      password === undefined ? delete process.env.INTERNAL_ANALYTICS_PASSWORD : process.env.INTERNAL_ANALYTICS_PASSWORD = password;
      process.env.INGESTION_TOKEN = ingestion;
      assert.equal(status("/internal/analytics", basic(ingestion)), 404);
      assert.equal(status("/api/internal/analytics/dashboard", basic(ingestion)), 404);
    }
    delete process.env.INGESTION_TOKEN;
    // A password under 32 characters counts as unset: even the right one is refused.
    process.env.INTERNAL_ANALYTICS_PASSWORD = "short-but-not-empty";
    assert.equal(status("/internal/analytics", basic("short-but-not-empty")), 404);
    process.env.INTERNAL_ANALYTICS_PASSWORD = "test-only-secret-0123456789abcdef";
    assert.equal(status("/internal/analytics", basic("test-only-secret-0123456789abcdef-x")), 401);
    assert.equal(proxy(new NextRequest("http://localhost/internal/analytics", { headers: basic("test-only-secret-0123456789abcdef") }))?.headers.get("x-middleware-next"), "1");
  } finally {
    for (const key of keys) before[key] === undefined ? delete process.env[key] : process.env[key] = before[key];
  }
});

test("private analytics lockout ignores a client-chosen X-Forwarded-For", () => {
  const keys = ["NODE_ENV", "INTERNAL_ANALYTICS_PASSWORD", "INGESTION_TOKEN"] as const;
  const before = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  // nginx sets X-Real-IP to the real address and appends it to X-Forwarded-For.
  const attempt = (spoofed: string) => proxy(new NextRequest("http://localhost/internal/analytics", {
    headers: { "x-forwarded-for": `${spoofed}, 192.0.2.44`, "x-real-ip": "192.0.2.44" }
  }))?.status;
  try {
    process.env.NODE_ENV = "production";
    process.env.INTERNAL_ANALYTICS_PASSWORD = "test-only-secret-0123456789abcdef";
    delete process.env.INGESTION_TOKEN;
    for (let i = 0; i < 5; i++) assert.equal(attempt(`198.18.0.${i}`), 401);
    // Rotating the forged first entry does not reset the real address's count.
    assert.equal(attempt("198.18.0.99"), 429);
    // Forging another address does not lock that address out.
    const operator = proxy(new NextRequest("http://localhost/internal/analytics", { headers: { "x-real-ip": "198.18.0.1" } }))?.status;
    assert.equal(operator, 401);
  } finally {
    for (const key of keys) before[key] === undefined ? delete process.env[key] : process.env[key] = before[key];
  }
});

test("navigation carries the exact reading locale and Hant uses English legacy UI fallback", () => {
  for (const locale of READING_LOCALES) {
    const selected = getReadingLocaleFromPathname(`/${locale}/universities/ucl`);
    // Only content languages have URLs (apps/web/lib/content-locales.ts): en and zh.
    assert.equal(localizeHref("/universities/university-of-oxford", selected), locale === "zh" ? "/zh/universities/university-of-oxford" : "/universities/university-of-oxford");
  }
  assert.equal(normalizeLocale("zh-Hant"), "en");
  assert.equal(normalizeLocale("zh-Hant-TW"), "en");
  assert.equal(normalizeLocale("zh"), "zh");
  assert.equal(readingLocaleForLink("/ja/universities/ucl", "en"), "ja");
  assert.equal(readingLocaleForLink("/zh-Hant/universities/ucl", "en"), "zh-Hant");
  assert.equal(readingLocaleForLink("/ja/universities/ucl", "fr"), "fr");
});

test("university metadata preserves the shared accepted index decision while ordinary new locales fail closed", () => {
  const previousPhaseTwo = process.env.NEXT_PUBLIC_MULTILINGUAL_PHASE_TWO;
  process.env.NEXT_PUBLIC_MULTILINGUAL_PHASE_TWO = "1";
  try {
  const languages = { en: "https://eduaipolicy.org/universities/ucl", fr: "https://eduaipolicy.org/fr/universities/ucl", ja: "https://eduaipolicy.org/ja/universities/ucl", "x-default": "https://eduaipolicy.org/universities/ucl" };
  const eligible = localizeSurfaceMetadata({ title: "UCL policy", alternates: { canonical: languages.ja, languages }, robots: { index: true, follow: true }, openGraph: { url: languages.ja } }, "/universities/ucl", "ja");
  assert.deepEqual(eligible.alternates?.languages, languages);
  assert.equal(eligible.alternates?.canonical, languages.ja);
  assert.deepEqual(eligible.robots, { index: true, follow: true });

  const incomplete = localizeSurfaceMetadata({ title: "Tools", alternates: { canonical: "https://eduaipolicy.org/ja/tools" }, robots: { index: true, follow: true } }, "/tools", "ja");
  assert.equal(incomplete.robots?.index, false);
  assert.equal(incomplete.robots?.follow, true);
  // A /ja/ page no longer renders (proxy 301); its canonical is the English URL.
  assert.equal(incomplete.alternates?.canonical, "http://localhost:3000/tools");
  assert.equal(incomplete.alternates?.languages, undefined);
  } finally {
    if (previousPhaseTwo === undefined) delete process.env.NEXT_PUBLIC_MULTILINGUAL_PHASE_TWO;
    else process.env.NEXT_PUBLIC_MULTILINGUAL_PHASE_TWO = previousPhaseTwo;
  }
});
