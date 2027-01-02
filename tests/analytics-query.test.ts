import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildDashboardUrl,
  findAnalyticsPassword,
  parseArgs,
  projectDashboardSection,
} from "../scripts/analytics-query.mjs";

test("parseArgs resolves defaults, filters, and direct section automatically", () => {
  const now = new Date("2027-01-01T15:00:00Z");
  const def = parseArgs([], now);
  assert.equal(def.to, "2026-12-31");
  assert.equal(def.from, "2026-12-25");
  assert.equal(def.grain, "day");
  assert.equal(def.compare, true);
  assert.equal(def.section, "summary");

  const direct = parseArgs(["--days", "30", "--section", "direct", "--no-compare", "--country", "cn"], now);
  assert.equal(direct.from, "2026-12-02");
  assert.equal(direct.to, "2026-12-31");
  assert.equal(direct.compare, false);
  assert.deepEqual(direct.sources, ["direct"]);
  assert.deepEqual(direct.countries, ["CN"]);

  const url = buildDashboardUrl(direct);
  assert.equal(url.pathname, "/api/internal/analytics/dashboard");
  assert.equal(url.searchParams.get("compare"), "none");
  assert.equal(url.searchParams.get("source"), "direct");
  assert.equal(url.searchParams.get("country"), "CN");
});

test("parseArgs rejects invalid flags, grains, dates, and sections", () => {
  assert.throws(() => parseArgs(["--days", "0"]), /--days/);
  assert.throws(() => parseArgs(["--days", "181"]), /--days/);
  assert.throws(() => parseArgs(["--grain", "hour"]), /--grain/);
  assert.throws(() => parseArgs(["--from", "2026/12/01"]), /--from/);
  assert.throws(() => parseArgs(["--section", "raw_sql"]), /--section/);
  assert.throws(() => parseArgs(["--unknown"]), /Unknown argument/);
});

test("findAnalyticsPassword resolves env, checkout, and main-checkout worktree secrets with >=32-char floor", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "uapt-analytics-query-"));
  try {
    const mainDir = path.join(dir, "main");
    const wtDir = path.join(dir, "worktree");
    mkdirSync(path.join(mainDir, ".local", "secrets"), { recursive: true });
    mkdirSync(wtDir, { recursive: true });

    const fakeSecret = "a".repeat(40);
    writeFileSync(path.join(mainDir, ".local", "secrets", "analytics-20261214"), `${fakeSecret}\n`, "utf8");

    const fromMain = findAnalyticsPassword({ env: {}, repoRoot: wtDir, mainRoot: mainDir });
    assert.equal(fromMain.password, fakeSecret);
    assert.equal(fromMain.source, "main-checkout:.local/secrets");

    const envSecret = "b".repeat(36);
    const fromEnv = findAnalyticsPassword({
      env: { INTERNAL_ANALYTICS_PASSWORD: envSecret },
      repoRoot: wtDir,
      mainRoot: mainDir,
    });
    assert.equal(fromEnv.password, envSecret);
    assert.equal(fromEnv.source, "env:INTERNAL_ANALYTICS_PASSWORD");

    // Short password in env is ignored in favour of valid file, or fails closed when none exist.
    const emptyDir = path.join(dir, "empty");
    mkdirSync(emptyDir, { recursive: true });
    assert.throws(
      () => findAnalyticsPassword({ env: { INTERNAL_ANALYTICS_PASSWORD: "short" }, repoRoot: emptyDir, mainRoot: emptyDir }),
      /Analytics password not found/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("projectDashboardSection produces bounded summary and direct projections", () => {
  const sample = {
    meta: {
      query: { from: "2026-12-25", to: "2026-12-31" },
      generatedAt: "2027-01-02T00:00:00Z",
      timeZone: "America/Toronto",
      dataStatus: { onsite: "connected" },
      measurement: { version: "2026-11-06-v4", complete: true },
    },
    onsite: {
      current: {
        botPageViews: 100,
        unknownSourceShare: 0,
        latestEventAt: "2027-01-01T01:00:00Z",
        bot: { suspectedAutomation: { sessions: 12, pageViews: 15 } },
        summary: {
          visitors: 50,
          sessions: 52,
          engagedSessions: 5,
          bounceRate: 0.9,
          pageViews: 55,
          events: 60,
          sourceCategories: [{ label: "direct", count: 52, share: 0.945 }],
          sourceCategoryVisitors: [{ label: "direct", count: 48, share: 0.96 }],
          countries: [{ countryCode: "CN", pageViews: 40 }],
          devices: [{ deviceType: "desktop", pageViews: 54 }],
          topLandingPages: [{ label: "/zh/changes", count: 10 }],
          recent: [
            {
              createdAt: "2027-01-01T00:00:00Z",
              eventName: "page_view",
              pathname: "/zh/changes",
              countryCode: "CN",
              deviceType: "desktop",
              locale: "zh",
              sourceCategory: "direct",
              payload: { ua_chrome_major: 154, collector_version: "2026-11-06-v4" },
            },
          ],
        },
      },
    },
    gsc: { current: { totals: { clicks: 0, impressions: 3 } } },
    bing: { current: { totals: { clicks: 8, impressions: 245 } } },
    clarity: { available: false, error: "not configured", totals: { sessions: 0 } },
  };

  const summary = projectDashboardSection(sample, "summary") as Record<string, unknown>;
  assert.equal((summary.onsite as Record<string, unknown>).visitors, 50);
  assert.equal((summary.clarity as Record<string, unknown>).available, false);

  const direct = projectDashboardSection(sample, "direct") as { direct: { recentSample: Array<{ chromeMajor: number }> } };
  assert.equal(direct.direct.recentSample.length, 1);
  assert.equal(direct.direct.recentSample[0].chromeMajor, 154);
});
