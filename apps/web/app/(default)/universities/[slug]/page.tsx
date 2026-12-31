import { getLocalV6Bundle } from "@/lib/policy-v6-bundle";
import { hasGeneralRulesNotice, isSelectedGeneralRulesDraft } from "@/lib/policy-v6-local-scope";
import { universityPolicySeo } from "@/lib/university-policy-seo";
import { PolicyV6BundlePage } from "@/components/policy-v6-bundle-page";
import { PolicyV6LocalPage } from "@/components/policy-v6-local-page";
import { UniversityRecordPage } from "@/components/university-record-page";
import { UniversityLegalNotice } from "@/components/university-legal-notice";
import { isPolicyV6Preview } from "@/lib/policy-v6";
import { isReviewedClaim, loadUniversityPage } from "@/lib/university-page-data";
import { hasCurrentIndexRecoveryBasis } from "@/lib/index-recovery-basis";
import { permanentRedirect } from "next/navigation";
import { isUiOnlyLocale, uiLocaleFragment } from "@/lib/content-locales";
import { getCatalogUniversityBySlug, getPublicUniversitySummaryBySlug } from "@/lib/catalog";
import { JsonLd } from "@/components/json-ld";
import { isStrongStudentSnapshot } from "@/components/student-policy-snapshot";
import { normalizeLocale, normalizeReadingLocale } from "@/lib/i18n";
import { redirectAliasSlugPage } from "@/lib/entity-alias-redirect";
import { getLocalizedAlternates } from "@/lib/i18n-metadata";
import { getLocalizedInstitutionName } from "@/lib/institution-localization";
import {
  buildIndexRecoveryDescription,
  buildIndexRecoveryTitle,
  getIndexRecoveryPilotLocaleRestriction,
  indexRecoveryPilotContent,
  isIndexRecoveryPilotSlug
} from "@/lib/index-recovery-pilot";
import { getLoadedPolicySnapshotBySlug } from "@/lib/policy-snapshots";
import { getSiteOgImageUrl } from "@/components/site-opengraph";
import { universityReadingMetadata, isNativeSchoolLocale } from "@/lib/university-reading-metadata";
import { universityReadingBasis } from "@/lib/university-reading-basis";
import { readDevelopmentPreviewQuery } from "@/lib/development-preview-query";
import { contentTagFor, tagContent } from "@/lib/content-cache-tags";

type PublicUniversitySummary = NonNullable<Awaited<ReturnType<typeof getPublicUniversitySummaryBySlug>>>;

interface UniversityPageProps {
  params: Promise<{
    locale?: string;
    slug: string;
  }>;
  searchParams?: Promise<{
    for?: string | string[];
    layout?: string | string[];
  }>;
}

// Production never reads searchParams here, so any slug is rendered on its
// first request and then served from the ISR cache. Render once per content
// release (docs/render-once.md): the page changes only when a content switch
// expires its `school:<slug>`/`catalog` tags, never on a timer.
export const dynamicParams = true;
export const revalidate = false;

export function generateStaticParams(): Array<{ slug: string }> {
  return [];
}

export async function generateMetadata({ params, searchParams }: UniversityPageProps) {
  const { locale: localeParam, slug } = await params;
  const locale = normalizeLocale(localeParam);
  const readingLocale = normalizeReadingLocale(localeParam);
  await redirectAliasSlug(slug, localeParam);
  const layout = (await readDevelopmentPreviewQuery(searchParams))?.layout;
  const university = await getCatalogUniversityBySlug(slug);
  const publicSummary = await getPublicUniversitySummaryBySlug(slug);
  const preview = isPolicyV6Preview(slug, layout);
  const view = preview || layout === "v6" ? getLocalV6Bundle(slug, locale) : undefined;
  if (university && publicSummary && (preview || isSelectedGeneralRulesDraft(view))) {
    const metadataBasis = universityReadingBasis(slug, publicSummary) ?? { recordSha256: "", originalEvidenceSha256: "" };
    const localizedMetadata = await universityReadingMetadata(slug, `/universities/${slug}`, readingLocale, metadataBasis, publicSummary);
    if (hasGeneralRulesNotice(view)) {
      const title = university.name + (locale === "zh" ? " 相关规定" : " — Related rules");
      return { title, ...(process.env.NODE_ENV === "development" ? { robots: { index: false, follow: false } } : localizedMetadata) };
    }
    const seo = universityPolicySeo(publicSummary, locale);
    return {...seo,
      ...localizedMetadata,
      ...(process.env.NODE_ENV === "development" ? {robots: {index: false, follow: false}} : {}),
      twitter: {card: "summary_large_image", title: seo.title, description: seo.description, images: [getSiteOgImageUrl(locale)]},
      openGraph: {title: seo.title, description: seo.description, images: [getSiteOgImageUrl(locale)], url: String(seo.alternates.canonical), type: "article"}
    };
  }
  const displayName = university
    ? getLocalizedInstitutionName(university.slug, university.name, locale)
    : undefined;
  const pilotLocaleRestriction = getIndexRecoveryPilotLocaleRestriction(slug);
  const localizedMetadata = publicSummary
    ? await universityReadingMetadata(slug, `/universities/${slug}`, readingLocale, universityReadingBasis(slug, publicSummary) ?? { recordSha256: "", originalEvidenceSha256: "" }, publicSummary)
    : undefined;
  const alternates = localizedMetadata?.alternates ?? getLocalizedAlternates(
    `/universities/${slug}`, locale,
    pilotLocaleRestriction ? { restrictLocales: pilotLocaleRestriction } : undefined
  );
  const canonical = String(alternates.canonical);

  const metadataSnapshot = isIndexRecoveryPilotSlug(slug)
    ? await getLoadedPolicySnapshotBySlug(slug) : undefined;
  const basisVerified = Boolean(publicSummary && hasCurrentIndexRecoveryBasis(slug, publicSummary.claims));
  const titleBasisVerified = basisVerified && (isStrongStudentSnapshot(metadataSnapshot) ||
    (isIndexRecoveryPilotSlug(slug) && Boolean(indexRecoveryPilotContent[slug].claimsSummary)));
  const pilotTitle = university && displayName
    ? buildIndexRecoveryTitle(displayName, slug, titleBasisVerified)
    : undefined;
  const pilotDescription = university && publicSummary
    ? await buildPilotDescription(slug, publicSummary)
    : undefined;

  const title = pilotTitle
    ? `${pilotTitle} | University AI Policy Tracker`
    : university
      ? `${displayName} AI policy | University AI Policy Tracker`
      : "University not found";
  const description = pilotDescription ??
    (university && publicSummary
      ? isIndexRecoveryPilotSlug(slug)
        ? `${displayName} AI policy record with reviewed claims and official sources.`
        : `${displayName} AI policy record with reviewed claims, official sources, and a student-first policy snapshot.`
      : "University AI Policy Tracker record not found.");

  return {
    title,
    description,
    alternates,
    ...(localizedMetadata?.robots ? { robots: localizedMetadata.robots } : {}),
    ...((process.env.NODE_ENV === "development" && isPolicyV6Preview(slug, layout)) ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      title,
      description,
      images: [getSiteOgImageUrl(locale)],
      url: canonical,
      type: "article"
    }
  };
}

async function buildPilotDescription(
  slug: string,
  publicSummary: PublicUniversitySummary
): Promise<string | undefined> {
  if (!isIndexRecoveryPilotSlug(slug)) return undefined;

  const loadedSnapshot = await getLoadedPolicySnapshotBySlug(slug);
  const strongSnapshotSummary = isStrongStudentSnapshot(loadedSnapshot)
    ? loadedSnapshot.snapshot.summary
    : undefined;
  const reviewedClaimCount = publicSummary.claims.filter((claim) =>
    isReviewedClaim(claim.reviewState)
  ).length;

  return buildIndexRecoveryDescription({
    slug,
    basisVerified: hasCurrentIndexRecoveryBasis(slug, publicSummary.claims),
    strongSnapshotSummary,
    reviewedClaimCount,
    officialSourceCount: publicSummary.officialSources.length
  });
}

export default async function UniversityPage({
  params,
  searchParams
}: UniversityPageProps) {
  const { locale: localeParam, slug } = await params;
  const locale = normalizeLocale(localeParam);
  const readingLocale = normalizeReadingLocale(localeParam);
  await redirectAliasSlug(slug, localeParam);
  await tagContent("catalog", contentTagFor.school(slug));
  const page = await loadUniversityPage(slug, locale, readingLocale, await readDevelopmentPreviewQuery(searchParams));
  const { university } = page;
  const legalNotice = <UniversityLegalNotice name={getLocalizedInstitutionName(slug, university.name, locale)} country={university.country} readingLocale={readingLocale} />;
  if (page.kind === "bundle") {
    return <>{page.structuredData ? <JsonLd data={page.structuredData} /> : null}<PolicyV6BundlePage university={page.university} data={page.data} view={page.view} locale={locale} sharedUiText={page.sharedUiText} relatedUniversities={page.relatedUniversities} />{legalNotice}</>;
  }
  if (page.kind === "evidence") {
    return <>{page.structuredData ? <JsonLd data={page.structuredData} /> : null}<PolicyV6LocalPage university={page.university} data={page.data} evidence={page.evidence} locale={locale} sharedUiText={page.sharedUiText} relatedUniversities={page.relatedUniversities}/>{legalNotice}</>;
  }
  // A plain call keeps the element tree visible to the localized route wrapper.
  return <>{UniversityRecordPage({ page })}{legalNotice}</>;
}

async function redirectAliasSlug(
  slug: string,
  localeParam: string | undefined
): Promise<void> {
  await redirectAliasSlugPage(slug, normalizeLocale(localeParam), (canonicalSlug) => `/universities/${canonicalSlug}`);
  await redirectUiOnlyLocale(slug, localeParam);
}

/** /<uiLocale>/universities/<slug> without native content: the English page with that UI (lib/content-locales.ts). */
async function redirectUiOnlyLocale(slug: string, localeParam: string | undefined): Promise<void> {
  if (!localeParam || !isUiOnlyLocale(localeParam)) return;
  if (await isNativeSchoolLocale(slug, localeParam)) return;
  permanentRedirect(`/universities/${slug}${uiLocaleFragment(localeParam)}`);
}
