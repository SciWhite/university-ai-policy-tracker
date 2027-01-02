import { isConfirmedEmptyDiff, isIndexPolicySitemapAlias, isMaintenanceOnlyChangeCategories } from "./change-index-policy";
import { hasRecordedChanges } from "./change-presentation";
import { getEntityAliasResolver } from "./entity-aliases";
import { loadSelectedChangeEventIndex } from "./change-events-api";
import { getIndexRecoveryLastModified } from "@/lib/index-recovery-dates";
import type { CatalogPolicySource } from "@uapt/shared";
import { getCatalogUniversities, getPublicUniversitySummaryBySlug } from "@/lib/catalog";
import { getStagedPublicSummaries } from "@/lib/staged-public-data";
import { getChangeIndexData, getReleaseChangeRecords } from "@/lib/change-records";
import { readRecordCorrectionChanges } from "@/lib/record-correction-changes";
import { getKnownReleaseIds, getKnownReleaseSummaries, getReleaseDiff, type ReleaseDiff } from "@/lib/release-diffs";
import {
  rankingLandingSpecs,
  regionLandingSpecs,
  themeLandingSpecs
} from "@/lib/reference-pages";
import { getPublishableAnalysisThemeSpecs } from "@/lib/policy-analysis-pages";
import { getMonthlyReport, getMonthlyReportCoverageSlug } from "@/lib/reports";
import { monthlyReportSlugs } from "@/lib/monthly-report-registry";
import {
  DEFAULT_LOCALE,
  VISIBLE_LOCALES,
  SUPPORTED_LOCALES,
  DEFAULT_LOCALE as DEFAULT_READING_LOCALE,
  isMultilingualPhaseTwoEnabled,
  withLocalePrefix
} from "@/lib/i18n";
import { getSiteBaseUrl } from "@/lib/site-url";
import { uniqueSitemapEntries } from "@/lib/sitemap-entries";
import {
  isIndexRecoveryPilotSlug
} from "@/lib/index-recovery-pilot";
import { publishedV6Enabled, isPublishedV6Slug } from "@/lib/policy-v6-published-gate";
import { publishedV6RevisionIds } from "@/lib/policy-v6-published";
import { universityReadingBasis } from "@/lib/university-reading-basis";
import { universityReadingIndexLocales } from "@/lib/university-reading-metadata";
import { READING_LOCALES, type ReadingLocale } from "@/lib/language-catalog";
import { CONTENT_LOCALES } from "@/lib/content-locales";

export interface SitemapEntry {
  url: string;
  lastModified: Date;
}

// The sitemap protocol caps each file at 50,000 URLs, so the sitemap is served
// as an index of per-section child sitemaps. Only visible locales get a child;
// hidden auto-redirect locales (es/nl/ms) and localized change-diff mirrors are
// intentionally excluded to keep crawl budget on canonical English content.
const VISIBLE_NON_DEFAULT_LOCALES = VISIBLE_LOCALES.filter(
  (locale) => locale !== DEFAULT_LOCALE
);
// Content-language URLs only (lib/content-locales.ts, 2026-11-22): the localized static routes
// and event pages are listed in Simplified Chinese; the other reading locales list only the
// native-language school pages that pass universityReadingIndexLocales.
const LEGACY_LOCALIZED_STATIC_LOCALES = CONTENT_LOCALES.filter(locale => locale !== DEFAULT_LOCALE);
const READING_SITEMAP_LOCALES = READING_LOCALES.filter(locale => locale !== DEFAULT_READING_LOCALE);

// Release-scoped diff pages are only listed for the most recent releases; older
// diffs stay reachable through /changes and the feeds without competing for
// crawl budget in the sitemap.
const RECENT_RELEASE_SITEMAP_COUNT = 2;

// The accepted sitemap also lists this release's event pages in the legacy UI
// locales; every other localized change page stays out of the sitemap.
const LOCALIZED_EVENT_SITEMAP_REVISIONS = new Set(["paris-northwestern-v6-r1-20261022"]);

export const SITEMAP_SECTION_IDS = [
  "core",
  "universities",
  "changes",
  ...READING_SITEMAP_LOCALES
] as const;

export type SitemapSectionId = (typeof SITEMAP_SECTION_IDS)[number];

export function isSitemapSectionId(value: string): value is SitemapSectionId {
  return (SITEMAP_SECTION_IDS as readonly string[]).includes(value);
}

// Report months come from the active content release.
const monthlyReportRoutes = () => monthlyReportSlugs().map(
  (slug) => `/reports/monthly/${slug}`
);

const staticRoutes = () => [
  "/contact", "/support", "/privacy", "/terms", "/about",
  "",
  "/university-ai-policy-database",
  "/universities",
  "/tools",
  "/sources",
  "/reports",
  ...monthlyReportRoutes(),
  "/reports/outreach",
  "/widgets",
  "/search",
  "/contribute",
  "/review",
  "/api-reference",
  "/mcp",
  "/analysis",
  "/analysis/policy-coverage",
  "/coverage",
  "/coverage/qs-2026",
  "/rankings",
  "/source-health",
  "/review/queue",
  "/methodology",
  "/citation",
  "/datasets",
  "/changes"
];

const referenceRoutes = [
  ...rankingLandingSpecs.map((spec) => `/rankings/${spec.slug}`),
  ...regionLandingSpecs.map((spec) => `/regions/${spec.slug}`),
  ...themeLandingSpecs.map((spec) => `/themes/${spec.slug}`)
] as const;

const phaseOneLocalizedStaticRoutes = [
  "/contact", "/support", "/privacy", "/terms", "/mcp",
  "",
  "/search",
  "/universities",
  "/rankings",
  "/analysis",
  "/changes",
  "/methodology",
  "/about",
  "/citation",
  "/datasets",
  "/contribute"
] as const;

const phaseTwoLocalizedStaticRoutes = () => [
  "/university-ai-policy-database",
  "/tools",
  "/sources",
  "/coverage",
  "/coverage/qs-2026",
  "/source-health",
  "/reports",
  ...monthlyReportRoutes(),
  "/reports/outreach"
];

export async function getSitemapLastPublishedAt(): Promise<Date> {
  const releases = await getKnownReleaseSummaries();
  const latest = releases[releases.length - 1];
  const parsed = latest ? new Date(latest.publishedAt) : undefined;

  return parsed && !Number.isNaN(parsed.getTime()) ? parsed : new Date();
}

export async function buildSitemapSection(
  section: SitemapSectionId
): Promise<SitemapEntry[]> {
  switch (section) {
    case "core":
      return uniqueSitemapEntries(await buildCoreSection());
    case "universities":
      return uniqueSitemapEntries(await buildUniversitiesSection());
    case "changes":
      return uniqueSitemapEntries(await buildChangesSection());
    default:
      return uniqueSitemapEntries(await buildLocaleSection(section));
  }
}

async function buildCoreSection(): Promise<SitemapEntry[]> {
  const baseUrl = getSiteBaseUrl();
  const publishedAt = await getSitemapLastPublishedAt();
  const analysisThemeRoutes = await getAnalysisThemeRoutes();
  const reportCoverageRoutes = await getReportCoverageRoutes();

  return [
    ...staticRoutes(),
    ...referenceRoutes,
    ...analysisThemeRoutes,
    ...reportCoverageRoutes
  ].map((route) => ({
    url: new URL(route || "/", baseUrl).toString(),
    lastModified: publishedAt
  }));
}

async function buildUniversitiesSection(): Promise<SitemapEntry[]> {
  const baseUrl = getSiteBaseUrl();
  const publishedAt = await getSitemapLastPublishedAt();
  const aliases = await getEntityAliasResolver();
  const universities = (await getCatalogUniversities()).filter(row => !aliases.slugAliases.has(row.slug) && !isIndexPolicySitemapAlias(row.slug));

  const universityEntries = await Promise.all(universities.map(async (university) => {
    const latestSourceDate = getLatestSourceDate(university.sources);

    return {
      url: new URL(`/universities/${university.slug}`, baseUrl).toString(),
      lastModified: isIndexRecoveryPilotSlug(university.slug)
        ? await getIndexRecoveryLastModified(university.slug)
        : latestSourceDate ? new Date(latestSourceDate) : publishedAt
    };
  }));
  return [...universityEntries, {
    url: new URL("/universities/eth-zurich", baseUrl).toString(),
    lastModified: new Date("2026-10-02T00:00:00.000Z")
  }];
}

async function buildChangesSection(): Promise<SitemapEntry[]> {
  const baseUrl = getSiteBaseUrl();
  const publishedAt = await getSitemapLastPublishedAt();
  const changeRecords = (await getChangeIndexData()).data.records;
  const releases = await getKnownReleaseSummaries();
  const aliases = await getEntityAliasResolver();
  // Failure to load current protected history keeps every legacy candidate.
  const eventIndex = await loadSelectedChangeEventIndex().catch(() => undefined);
  const protectedEvents = new Set(eventIndex?.rows.map(row => `${row.revision}/${row.slug}`));
  const canonicalSlug = (slug: string) => !aliases.slugAliases.has(slug) && !isIndexPolicySitemapAlias(slug);
  const eventRows = (eventIndex?.rows ?? []).filter(row => canonicalSlug(row.slug));
  const substantiveEventRows = eventRows.filter(row => !isMaintenanceOnlyChangeCategories(row.categories));
  const maintenanceOnlyEventRows = eventRows.filter(row => isMaintenanceOnlyChangeCategories(row.categories));
  const maintenanceOnlyEventKeys = new Set(
    maintenanceOnlyEventRows.map(row => `${row.revision}/${row.slug}`)
  );
  const maintenanceOnlyEventUrls = new Set(
    maintenanceOnlyEventRows.map(row => row.url)
  );
  const substantiveRevisions = new Set(substantiveEventRows.map(row => row.revision));
  const allEventSlugs = new Set(eventRows.map(row => row.slug));

  const recentReleases = [...releases.slice(-RECENT_RELEASE_SITEMAP_COUNT), ...(await readRecordCorrectionChanges()).map(entry => ({releaseId: entry.revision, publishedAt: entry.publishedAt}))];
  const releaseEntries = await Promise.all(
    recentReleases.map(async ({ releaseId, publishedAt: releasePublishedAt }) => {
      const records = (await getReleaseChangeRecords(releaseId)) ?? [];
      const releaseDate = toValidDate(releasePublishedAt) ?? publishedAt;
      const substantiveRecords = records.filter(record =>
        hasRecordedChanges(record) &&
        !maintenanceOnlyEventKeys.has(`${releaseId}/${record.slug}`) &&
        !isConfirmedEmptyDiff(record, {releaseId, locale: "en", alias: aliases.slugAliases.has(record.slug), eventState: !eventIndex ? "unknown" : protectedEvents.has(`${releaseId}/${record.slug}`) ? "present" : "none"})
      );
      const routes = [
        ...(substantiveRecords.length > 0 || substantiveRevisions.has(releaseId) ? [`/changes/${releaseId}`] : []),
        ...substantiveRecords.map((record) => `/changes/${releaseId}/${record.slug}`)
      ];

      return routes.map(
        (route) => ({
          url: new URL(route, baseUrl).toString(),
          lastModified: releaseDate
        })
      );
    })
  );

  // Only index releases, school histories, and revision events with substantive
  // policy/claim changes; maintenance-only and page-supplement pages remain
  // reachable at HTTP 200 with noindex and stay out of the sitemap.
  const releaseDates = new Map(releases.map(({ releaseId, publishedAt: releasePublishedAt }) => [releaseId, toValidDate(releasePublishedAt)]));
  const knownReleaseIds = [...new Set([...(await getKnownReleaseIds()), ...publishedV6RevisionIds()])];
  const releaseDiffHasChanges = (diff: ReleaseDiff | undefined) =>
    Boolean(
      diff?.entities.some((entity) =>
        hasRecordedChanges({
          diffRows: entity.rows,
          added: entity.added,
          modified: entity.modified,
          trackerRemovedClaims: entity.trackerRemovedClaims,
          sourceAdded: entity.sourceAdded,
          sourceRemoved: entity.sourceRemoved,
          sourceSnapshotChanged: entity.sourceSnapshotChanged
        })
      )
    );
  const substantiveReleaseIds: string[] = [];
  for (const releaseId of knownReleaseIds) {
    if (substantiveRevisions.has(releaseId)) {
      substantiveReleaseIds.push(releaseId);
      continue;
    }
    if (releaseDiffHasChanges(await getReleaseDiff(releaseId))) {
      substantiveReleaseIds.push(releaseId);
    }
  }
  // A substantive event revision outside knownReleaseIds gets a release URL only if it has release records.
  for (const revision of substantiveRevisions) {
    if (!knownReleaseIds.includes(revision) && (await getReleaseDiff(revision))) {
      substantiveReleaseIds.push(revision);
    }
  }
  const releaseIndexEntries = substantiveReleaseIds.map(releaseId => ({
    url: new URL(`/changes/${releaseId}`, baseUrl).toString(),
    lastModified: releaseDates.get(releaseId) ?? publishedAt
  }));
  const schoolHistoryDates = new Map<string, Date>();
  for (const row of substantiveEventRows) {
    const date = toValidDate(row.publishedAt ?? undefined) ?? publishedAt;
    const latest = schoolHistoryDates.get(row.slug);
    if (!latest || date > latest) schoolHistoryDates.set(row.slug, date);
  }
  const eventEntries = substantiveEventRows.flatMap(row => [
    row.url,
    ...(LOCALIZED_EVENT_SITEMAP_REVISIONS.has(row.revision) ? LEGACY_LOCALIZED_STATIC_LOCALES.map(locale => withLocalePrefix(row.url, locale)) : [])
  ].map(route => ({
    url: new URL(route, baseUrl).toString(),
    lastModified: toValidDate(row.publishedAt ?? undefined) ?? publishedAt
  })));
  const schoolHistoryEntries = [...schoolHistoryDates].map(([slug, lastModified]) => ({
    url: new URL(`/changes/${slug}`, baseUrl).toString(),
    lastModified
  }));

  return [
    ...releaseIndexEntries,
    ...schoolHistoryEntries,
    ...eventEntries,
    ...changeRecords.filter(record =>
      !/^\/(?:zh\/|fr\/|pl\/)?universities\//.test(record.changeUrl) &&
      !maintenanceOnlyEventUrls.has(record.changeUrl) &&
      Boolean(
        record.newlyExtractedClaims ||
        record.policyTextChanged ||
        record.removed ||
        record.trackerRemovedClaims ||
        record.sourceAdded ||
        record.sourceRemoved ||
        record.sourceSnapshotChanged ||
        record.primaryDiff
      ) &&
      (!allEventSlugs.has(record.slug) || schoolHistoryDates.has(record.slug))
    ).map((record) => ({
      url: new URL(record.changeUrl, baseUrl).toString(),
      lastModified:
        toValidDate(record.lastChangedAt ?? record.lastCheckedAt) ?? publishedAt
    })),
    ...releaseEntries.flat()
  ];
}

async function buildLocaleSection(
  locale: ReadingLocale
): Promise<SitemapEntry[]> {
  const baseUrl = getSiteBaseUrl();
  const publishedAt = await getSitemapLastPublishedAt();
  const phaseTwoEnabled = isMultilingualPhaseTwoEnabled();
  const analysisThemeRoutes = await getAnalysisThemeRoutes();
  const aliases = await getEntityAliasResolver();
  const universities = (await getCatalogUniversities()).filter(row => !aliases.slugAliases.has(row.slug) && !isIndexPolicySitemapAlias(row.slug));
  const staticEntries = LEGACY_LOCALIZED_STATIC_LOCALES.includes(locale as (typeof LEGACY_LOCALIZED_STATIC_LOCALES)[number]) ? [
    ...phaseOneLocalizedStaticRoutes,
    ...(phaseTwoEnabled ? phaseTwoLocalizedStaticRoutes() : []),
    ...(phaseTwoEnabled ? referenceRoutes : []),
    ...(phaseTwoEnabled ? await getReportCoverageRoutes() : []),
    ...analysisThemeRoutes
  ].map((route) => ({
    url: new URL(withLocalePrefix(route || "/", locale), baseUrl).toString(),
    lastModified: publishedAt
  })) : [];
  const summaries = new Map((await getStagedPublicSummaries()).map(summary => [summary.entity.slug, summary]));
  // Eligibility can read and verify per-school translations. Do not enqueue
  // the entire catalog at once or turn capacity rejection into missing URLs.
  const eligibleUniversityEntries: SitemapEntry[] = [];
  for (const university of universities) {
    if (process.env.NODE_ENV === "development") continue;
    const usePublishedV6 = publishedV6Enabled() && isPublishedV6Slug(university.slug);
    const summary = usePublishedV6
      ? await getPublicUniversitySummaryBySlug(university.slug)
      : summaries.get(university.slug);
    const basis = summary ? universityReadingBasis(university.slug, summary) : undefined;
    const indexBasis = basis ?? { recordSha256: "", originalEvidenceSha256: "" };
    if (!summary || !(await universityReadingIndexLocales(university.slug, indexBasis, summary, locale)).includes(locale)) continue;
    const latestSourceDate = getLatestSourceDate(university.sources);

    eligibleUniversityEntries.push({
      url: new URL(
        withLocalePrefix(`/universities/${university.slug}`, locale),
        baseUrl
      ).toString(),
      lastModified: isIndexRecoveryPilotSlug(university.slug)
        ? await getIndexRecoveryLastModified(university.slug)
        : latestSourceDate ? new Date(latestSourceDate) : publishedAt
    });
  }

  return [...staticEntries, ...eligibleUniversityEntries];
}

async function getAnalysisThemeRoutes(): Promise<string[]> {
  return (await getPublishableAnalysisThemeSpecs()).map(
    (spec) => `/analysis/${spec.slug}`
  );
}

async function getReportCoverageRoutes(): Promise<string[]> {
  const monthlyReports = await Promise.all(
    monthlyReportSlugs().map((slug) => getMonthlyReport(slug))
  );

  return monthlyReports.flatMap((report) =>
    report
      ? report.coverageGroups.map(
          (group) =>
            `/reports/monthly/${report.slug}/coverage/${getMonthlyReportCoverageSlug(group)}`
        )
      : []
  );
}

function getLatestSourceDate(
  sources: CatalogPolicySource[]
): string | undefined {
  return sources
    .flatMap((source) => [source.lastCheckedAt, source.lastChangedAt])
    .filter((value): value is string => Boolean(value))
    .sort((a, b) => b.localeCompare(a))[0];
}

function toValidDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}
