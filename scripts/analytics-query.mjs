#!/usr/bin/env node
// Read-only query client for eduaipolicy.org private analytics dashboard
// (`/api/internal/analytics/dashboard`, backed by Supabase read-only RPCs,
// GSC, Bing Webmaster, and Clarity).
//
// Credentials stay outside Git: reads `INTERNAL_ANALYTICS_PASSWORD` or
// `UAPT_ANALYTICS_PASSWORD_FILE`, falling back to `.local/secrets/analytics-20261214`
// in this checkout or the main checkout when run from a git worktree.
// Never prints passwords, Basic Auth headers, or raw secret contents.
//
// Usage:
//   node scripts/analytics-query.mjs [--from YYYY-MM-DD] [--to YYYY-MM-DD]
//     [--days 7] [--grain day|week|month] [--no-compare]
//     [--source direct] [--country CN] [--device desktop] [--locale zh]
//     [--section summary|direct|sources|pages|bots|api|gsc|bing|clarity|all]
//     [--base-url https://eduaipolicy.org]
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_BASE_URL = "https://eduaipolicy.org";
const DEFAULT_USERNAME = "uapt";
const DEFAULT_SECRET_REL_PATH = ".local/secrets/analytics-20261214";
const MIN_PASSWORD_LENGTH = 32;
const VALID_GRAINS = new Set(["day", "week", "month"]);
const VALID_SECTIONS = new Set([
  "summary",
  "direct",
  "sources",
  "pages",
  "bots",
  "api",
  "gsc",
  "bing",
  "clarity",
  "all",
]);

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Resolve main checkout root when invoked from a linked git worktree. */
export function mainCheckoutRoot(root = repoRoot) {
  const dotGit = path.join(root, ".git");
  try {
    const match = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, "utf8"));
    const marker = `${path.sep}.git${path.sep}worktrees${path.sep}`;
    if (match && match[1].includes(marker)) {
      return match[1].slice(0, match[1].indexOf(marker));
    }
  } catch {
    // Main checkout (.git is a directory) or absent.
  }
  return root;
}

/** Locate the read-only dashboard password without printing or logging its value. */
export function findAnalyticsPassword(options = {}) {
  const env = options.env ?? process.env;
  const root = options.repoRoot ?? repoRoot;
  const mainRoot = options.mainRoot ?? mainCheckoutRoot(root);

  const directEnv = env.INTERNAL_ANALYTICS_PASSWORD?.trim();
  if (directEnv && directEnv.length >= MIN_PASSWORD_LENGTH) {
    return { password: directEnv, source: "env:INTERNAL_ANALYTICS_PASSWORD" };
  }

  const candidateFiles = [];
  if (env.UAPT_ANALYTICS_PASSWORD_FILE?.trim()) {
    const custom = env.UAPT_ANALYTICS_PASSWORD_FILE.trim();
    candidateFiles.push(path.isAbsolute(custom) ? custom : path.join(root, custom));
  }
  candidateFiles.push(path.join(root, DEFAULT_SECRET_REL_PATH));
  if (mainRoot !== root) {
    candidateFiles.push(path.join(mainRoot, DEFAULT_SECRET_REL_PATH));
  }

  for (const file of candidateFiles) {
    if (!existsSync(file)) continue;
    const value = readFileSync(file, "utf8").trim();
    if (value.length >= MIN_PASSWORD_LENGTH) {
      return {
        password: value,
        source: file === path.join(root, DEFAULT_SECRET_REL_PATH)
          ? "checkout:.local/secrets"
          : file === path.join(mainRoot, DEFAULT_SECRET_REL_PATH)
            ? "main-checkout:.local/secrets"
            : "env:UAPT_ANALYTICS_PASSWORD_FILE",
      };
    }
  }

  throw new Error(
    "Analytics password not found (expected >=32 chars in INTERNAL_ANALYTICS_PASSWORD, UAPT_ANALYTICS_PASSWORD_FILE, or .local/secrets/analytics-20261214)."
  );
}

function formatTorontoDate(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "America/Toronto",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "0000";
  const month = parts.find((p) => p.type === "month")?.value ?? "00";
  const day = parts.find((p) => p.type === "day")?.value ?? "00";
  return `${year}-${month}-${day}`;
}

function shiftIsoDate(isoDate, deltaDays) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export function parseArgs(argv, now = new Date()) {
  const yesterday = shiftIsoDate(formatTorontoDate(now), -1);
  const options = {
    from: undefined,
    to: undefined,
    days: 7,
    grain: "day",
    compare: true,
    sources: [],
    countries: [],
    devices: [],
    locales: [],
    section: "summary",
    baseUrl: DEFAULT_BASE_URL,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = () => {
      const value = argv[++i];
      if (value === undefined) throw new Error(`${flag} requires a value`);
      return value;
    };
    if (flag === "--from") options.from = next();
    else if (flag === "--to") options.to = next();
    else if (flag === "--days") options.days = Number(next());
    else if (flag === "--grain") options.grain = next();
    else if (flag === "--no-compare") options.compare = false;
    else if (flag === "--source") options.sources.push(next().trim().toLowerCase());
    else if (flag === "--country") options.countries.push(next().trim().toUpperCase());
    else if (flag === "--device") options.devices.push(next().trim().toLowerCase());
    else if (flag === "--locale") options.locales.push(next().trim().toLowerCase());
    else if (flag === "--section") options.section = next().trim().toLowerCase();
    else if (flag === "--base-url") options.baseUrl = next().trim();
    else if (flag === "--help" || flag === "-h") options.help = true;
    else throw new Error(`Unknown argument: ${flag}`);
  }

  if (options.help) return options;

  if (!Number.isInteger(options.days) || options.days < 1 || options.days > 180) {
    throw new Error("--days must be an integer between 1 and 180");
  }
  if (!VALID_GRAINS.has(options.grain)) {
    throw new Error("--grain must be day, week, or month");
  }
  if (!VALID_SECTIONS.has(options.section)) {
    throw new Error(`--section must be one of: ${[...VALID_SECTIONS].join(", ")}`);
  }

  const to = options.to ?? yesterday;
  const from = options.from ?? shiftIsoDate(to, -(options.days - 1));
  for (const [label, value] of [["--from", from], ["--to", to]]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new Error(`${label} must be YYYY-MM-DD`);
    }
  }
  options.from = from;
  options.to = to;

  if (options.section === "direct" && !options.sources.includes("direct")) {
    options.sources.push("direct");
  }

  return options;
}

export function buildDashboardUrl(options) {
  const url = new URL("/api/internal/analytics/dashboard", options.baseUrl);
  url.searchParams.set("from", options.from);
  url.searchParams.set("to", options.to);
  url.searchParams.set("grain", options.grain);
  if (!options.compare) url.searchParams.set("compare", "none");
  for (const value of options.sources) url.searchParams.append("source", value);
  for (const value of options.countries) url.searchParams.append("country", value);
  for (const value of options.devices) url.searchParams.append("device", value);
  for (const value of options.locales) url.searchParams.append("locale", value);
  return url;
}

export function projectDashboardSection(data, section) {
  const cur = data?.onsite?.current;
  const sum = cur?.summary;
  const meta = {
    query: data?.meta?.query,
    generatedAt: data?.meta?.generatedAt,
    timeZone: data?.meta?.timeZone,
    dataStatus: data?.meta?.dataStatus,
    measurement: data?.meta?.measurement,
    gscCompleteThrough: data?.meta?.gscCompleteThrough,
  };

  if (section === "all") return data;

  if (section === "summary") {
    return {
      meta,
      onsite: {
        visitors: sum?.visitors ?? 0,
        sessions: sum?.sessions ?? 0,
        engagedSessions: sum?.engagedSessions ?? 0,
        bounceRate: sum?.bounceRate ?? 0,
        pageViews: sum?.pageViews ?? 0,
        events: sum?.events ?? 0,
        botPageViews: cur?.botPageViews ?? 0,
        suspectedAutomationSessions: cur?.bot?.suspectedAutomation?.sessions ?? 0,
        suspectedAutomationPageViews: cur?.bot?.suspectedAutomation?.pageViews ?? 0,
        unknownSourceShare: cur?.unknownSourceShare ?? 0,
        latestEventAt: cur?.latestEventAt ?? null,
        sourceCategories: sum?.sourceCategories ?? [],
        sourceCategoryVisitors: sum?.sourceCategoryVisitors ?? [],
        countries: (sum?.countries ?? []).slice(0, 10),
        devices: sum?.devices ?? [],
        topLandingPages: (sum?.topLandingPages ?? []).slice(0, 10),
      },
      gsc: data?.gsc?.current?.totals ?? null,
      bing: data?.bing?.current?.totals ?? null,
      clarity: data?.clarity
        ? {
            available: data.clarity.available,
            error: data.clarity.error,
            fetchedAt: data.clarity.fetchedAt,
            totals: data.clarity.totals,
          }
        : null,
    };
  }

  if (section === "direct") {
    return {
      meta,
      direct: {
        visitors: sum?.visitors ?? 0,
        sessions: sum?.sessions ?? 0,
        engagedSessions: sum?.engagedSessions ?? 0,
        bounceRate: sum?.bounceRate ?? 0,
        pageViews: sum?.pageViews ?? 0,
        events: sum?.events ?? 0,
        devices: sum?.devices ?? [],
        countries: sum?.countries ?? [],
        countryLanguages: sum?.countryLanguages ?? [],
        topLanguages: sum?.topLanguages ?? [],
        topLandingPages: sum?.topLandingPages ?? [],
        topPages: sum?.topPages ?? [],
        topEvents: sum?.topEvents ?? [],
        funnel: sum?.funnel ?? [],
        trend: sum?.trend ?? [],
        recentSample: (sum?.recent ?? []).slice(0, 20).map((r) => ({
          at: r.createdAt,
          event: r.eventName,
          path: r.pathname,
          country: r.countryCode,
          device: r.deviceType,
          locale: r.locale,
          source: r.sourceCategory,
          chromeMajor: r.payload?.ua_chrome_major ?? null,
          webdriver: r.payload?.webdriver ?? null,
          headlessUa: r.payload?.headless_ua ?? null,
          automationIpRange: r.payload?.automation_ip_range ?? null,
          collectorVersion: r.payload?.collector_version ?? null,
        })),
      },
    };
  }

  if (section === "sources") {
    return {
      meta,
      sourceCategories: sum?.sourceCategories ?? [],
      sourceCategoryVisitors: sum?.sourceCategoryVisitors ?? [],
      sourceMix: sum?.sourceMix ?? [],
      visitorSourceMix: sum?.visitorSourceMix ?? [],
      sourceTrend: cur?.sourceTrend ?? [],
      movers: data?.onsite?.movers?.sources ?? [],
    };
  }

  if (section === "pages") {
    return {
      meta,
      topLandingPages: sum?.topLandingPages ?? [],
      topPages: sum?.topPages ?? [],
      topEntities: sum?.topEntities ?? [],
      movers: data?.onsite?.movers?.pages ?? [],
    };
  }

  if (section === "bots") {
    return {
      meta,
      botPageViews: cur?.botPageViews ?? 0,
      bot: cur?.bot ?? null,
      botTrend: cur?.botTrend ?? [],
      quality: cur?.quality ?? null,
    };
  }

  if (section === "api") {
    return { meta, api: cur?.api ?? null };
  }

  if (section === "gsc") {
    return { meta, gsc: data?.gsc ?? null };
  }

  if (section === "bing") {
    return { meta, bing: data?.bing ?? null, bingAi: data?.bingAi ?? null };
  }

  if (section === "clarity") {
    return { meta, clarity: data?.clarity ?? null };
  }

  return data;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(
      readFileSync(fileURLToPath(import.meta.url), "utf8")
        .split("\n")
        .slice(1, 17)
        .join("\n")
    );
    return;
  }

  const { password, source } = findAnalyticsPassword();
  const url = buildDashboardUrl(options);
  const auth = `Basic ${Buffer.from(`${DEFAULT_USERNAME}:${password}`).toString("base64")}`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      authorization: auth,
      accept: "application/json",
      "user-agent": "uapt-analytics-query-readonly/1.0",
    },
  });

  if (!response.ok) {
    // Never echo headers, tokens, or upstream secret bodies.
    throw new Error(`dashboard GET failed: HTTP ${response.status} (credential source: ${source})`);
  }

  const data = await response.json();
  const projected = projectDashboardSection(data, options.section);
  console.log(JSON.stringify({ ok: true, credentialSource: source, ...projected }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`analytics-query: ${error.message}`);
    process.exit(1);
  });
}
