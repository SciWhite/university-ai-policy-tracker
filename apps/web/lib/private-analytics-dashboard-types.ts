import type { BingMetricRow, BingSummary } from "@/lib/bing-webmaster";
import type { BingAiPerformanceSnapshot } from "@/lib/bing-ai-performance";
import type { ClarityLiveInsightsSnapshot } from "@/lib/clarity-insights";
import type { GscMetricRow, GscSummary } from "@/lib/google-search-console";
import type { SeoGeoReports } from "./seo-geo-report-types";
import type {
  AnalyticsPeriod,
  PrivateAnalyticsSummary,
  PrivateAnalyticsTrendRow
} from "@/lib/private-analytics";

export type AnalyticsDashboardFocus =
  | "country"
  | "device"
  | "landing"
  | "locale"
  | "metric"
  | "page"
  | "query"
  | "source";

export interface AnalyticsDashboardFilters {
  countries: string[];
  devices: string[];
  locales: string[];
  sources: string[];
}

export interface AnalyticsDashboardQuery {
  compare: boolean;
  filters: AnalyticsDashboardFilters;
  focus?: AnalyticsDashboardFocus;
  focusKey?: string;
  from: string;
  grain: AnalyticsPeriod;
  previousFrom: string;
  previousTo: string;
  to: string;
}

export interface AnalyticsDashboardFilterOption {
  count: number;
  label: string;
  value: string;
}

export interface AnalyticsDashboardFilterOptions {
  countries: AnalyticsDashboardFilterOption[];
  devices: AnalyticsDashboardFilterOption[];
  locales: AnalyticsDashboardFilterOption[];
  sources: AnalyticsDashboardFilterOption[];
}

export interface AnalyticsDashboardSourceTrendRow {
  ai: number;
  direct: number;
  label: string;
  other: number;
  referral: number;
  search: number;
  unknown: number;
}

export interface AnalyticsDashboardApiMetrics {
  clientKinds: Array<{ count: number; label: string }>;
  searchIntents: Array<{ count: number; label: string }>;
  trafficKinds: Array<{ count: number; label: string }>;
  latencyBuckets: Array<{ count: number; label: string }>;
  queryKinds: Array<{ count: number; label: string }>;
  requests: number;
  zeroResultRequests: number;
}

export interface AnalyticsDashboardSuspectedAutomation {
  countries: Array<{ count: number; label: string }>;
  events: number;
  pageViews: number;
  sessions: number;
  signals: Array<{ count: number; label: string }>;
}

export interface AnalyticsDashboardBotDiagnostics {
  families: Array<{ count: number; label: string }>;
  knownFamilyPageViews: number;
  /** Sessions classified at read time as suspected automation; excluded from every human total. */
  suspectedAutomation: AnalyticsDashboardSuspectedAutomation;
  uniquePaths: number;
  unknownFamilyPageViews: number;
}

export interface AnalyticsDashboardQuality {
  excludedTestEvents: number;
  excludedTestPageViews: number;
  legacyUnclassifiedEvents: number;
  collectorVersions: Array<{ count: number; label: string }>;
  sessionIdCoverage: number;
  visitorIdCoverage: number;
}

export interface AnalyticsDashboardPeriod {
  api: AnalyticsDashboardApiMetrics;
  bot: AnalyticsDashboardBotDiagnostics;
  botPageViews: number;
  botTrend: PrivateAnalyticsTrendRow[];
  latestEventAt?: string;
  sourceTrend: AnalyticsDashboardSourceTrendRow[];
  summary: PrivateAnalyticsSummary;
  quality: AnalyticsDashboardQuality;
  unknownSourceShare: number;
}

export interface AnalyticsDashboardMover {
  change: number | null;
  current: number;
  label: string;
  previous: number;
}

export interface AnalyticsDashboardOpportunity extends GscMetricRow {
  opportunityScore: number;
}

export interface AnalyticsDashboardInsight {
  detail: { en: string; zh: string };
  id: string;
  score: number;
  title: { en: string; zh: string };
  tone: "attention" | "negative" | "positive" | "warning";
}

export interface AnalyticsDashboardDetail {
  current: number;
  key: string;
  kind: AnalyticsDashboardFocus;
  previous: number;
  rows: Array<{ label: string; value: string }>;
}

export interface AnalyticsDashboardResponse {
  seoGeo: SeoGeoReports;
  bingAi: BingAiPerformanceSnapshot;
  bing: {
    current: BingSummary;
    movers: {
      pages: AnalyticsDashboardMover[];
      queries: AnalyticsDashboardMover[];
    };
    previous: BingSummary;
  };
  clarity: ClarityLiveInsightsSnapshot;
  detail?: AnalyticsDashboardDetail;
  filterOptions: AnalyticsDashboardFilterOptions;
  gsc: {
    current: GscSummary;
    movers: {
      pages: AnalyticsDashboardMover[];
      queries: AnalyticsDashboardMover[];
    };
    opportunities: AnalyticsDashboardOpportunity[];
    previous: GscSummary;
  };
  insights: AnalyticsDashboardInsight[];
  meta: {
    baselines: {
      attribution: string;
      collector: string;
      tracking: string;
    };
    comparison: {
      bing: { eligible: boolean; reason?: { en: string; zh: string } };
      gsc: { eligible: boolean; reason?: { en: string; zh: string } };
      onsite: { eligible: boolean; reason?: { en: string; zh: string } };
      sources: { eligible: boolean; reason?: { en: string; zh: string } };
    };
    dataStatus: {
      bing: "connected" | "unavailable";
      clarity: "connected" | "unavailable";
      gsc: "connected" | "unavailable";
      onsite: "connected" | "unavailable";
      rpc: "fallback" | "ready";
    };
    measurement: {version: string; complete: boolean; rowLimit: number | null; fetchedRows: number; error?: string; definition: string};
    generatedAt: string;
    gscCompleteThrough?: string;
    partialDay: boolean;
    query: AnalyticsDashboardQuery;
    timeZone: "America/Toronto";
  };
  onsite: {
    current: AnalyticsDashboardPeriod;
    movers: {
      pages: AnalyticsDashboardMover[];
      sources: AnalyticsDashboardMover[];
    };
    previous: AnalyticsDashboardPeriod;
  };
}
