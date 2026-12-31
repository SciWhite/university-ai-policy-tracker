import { notFound } from "next/navigation";
import { bindPolicyV6ReadingEvidence } from "@/lib/policy-v6-reading-evidence";
import { getLocalV6Bundle } from "@/lib/policy-v6-bundle";
import { hasGeneralRulesNotice, isSelectedGeneralRulesDraft } from "@/lib/policy-v6-local-scope";
import { getV6PageInput } from "@/lib/policy-v6-page-input";
import { universityPolicyStructuredData } from "@/lib/university-policy-seo";
import { publishedV6Enabled, isPublishedV6Slug } from "@/lib/policy-v6-published-gate";
import { getPolicyV6IllustratedScene } from "@/lib/policy-v6-illustrated-scene";
import { getPolicyV6Data, isPolicyV6Preview, type PolicyV6Data } from "@/lib/policy-v6";
import { isCandidateRepairPreview } from "@/lib/public-record-repairs";
import { translatePolicyReferenceUi } from "@/lib/policy-reference-ui";
import { isStudentOnlyPolicyPage } from "@/lib/policy-page-audience";
import { isPublishedPolicyReferencePage, isPublishedUniversityAiToolsModule, preparePolicyReferenceScene } from "@/lib/policy-reference-preview";
import { policySupplementsAcceptedUiSources } from "@/components/policy-supplements";
import { getUniversityToolRecords } from "@/lib/university-tools";
import { approvedPolicySupplementSlugs } from "@/lib/policy-supplements";
import { hasCurrentIndexRecoveryBasis } from "@/lib/index-recovery-basis";
import { getIndexRecoveryLastModified } from "@/lib/index-recovery-dates";
import { registerClaimCardTexts } from "@/lib/evidence-dedup";
import { getCatalogUniversities, getCatalogUniversityBySlug, getPublicJsonUrl, getPublicUniversitySummaryBySlug } from "@/lib/catalog";
import { isStrongStudentSnapshot, normalizeStudentSnapshotRole } from "@/components/student-policy-snapshot";
import type { normalizeLocale, normalizeReadingLocale } from "@/lib/i18n";
import { getLocalizedInstitutionName } from "@/lib/institution-localization";
import { buildIndexRecoveryDescription, indexRecoveryPilotContent, isIndexRecoveryPilotSlug } from "@/lib/index-recovery-pilot";
import { getLoadedPolicySnapshotBySlug } from "@/lib/policy-snapshots";
import { getPolicyScenePilot } from "@/lib/policy-scene-pilot";
import { selectRelatedUniversities } from "@/lib/related-universities";
import { getStagedPublicSummaries } from "@/lib/staged-public-data";
import { getAbsoluteSiteUrl } from "@/lib/site-url";
import { groupReviewedClaimsByClaimType, groupReviewedClaimsBySnapshotDimensions } from "@/lib/university-claims-organization";
import { acceptedReadingUiText, getReadingTranslations, readingDisplayView, readingSummaryView, readingTranslation } from "@/lib/reading-translations";
import { readingDisplayRequirementsComplete, universityReadingIndexLocales, v6DisplayRequirements } from "@/lib/university-reading-metadata";
import { universityReadingBasis } from "@/lib/university-reading-basis";
import { policyV6Copy } from "@/lib/policy-v6-copy";
import { policyV6RecordCopy } from "@/lib/policy-v6-record-copy";
import { policyV6ReaderCopy } from "@/lib/policy-v6-reader-copy";
import { policyV6DensityCopy } from "@/lib/policy-v6-density-copy";
import { policyV6InteractionCopy } from "@/lib/policy-v6-interaction-copy";
import { v6ChangesCopy } from "@/lib/v6-changes-copy";
import { universityToolsUi } from "@/lib/university-tools-ui";
import { policyV6RetainedUiSources } from "@/lib/policy-v6-retained-ui-sources";
import { policyV6StaticUiText } from "@/lib/policy-v6-static-ui";
import { POLICY_V6_BASE_TIER_NOTICE } from "@/lib/policy-v6-tier";
import { schoolSwitcherLocales } from "@/lib/school-languages";
import { getPublicReadingUiText } from "@/lib/public-ui-translations";

type Locale = ReturnType<typeof normalizeLocale>;
type ReadingLocale = ReturnType<typeof normalizeReadingLocale>;
type ReadyTranslations = Extract<Awaited<ReturnType<typeof getReadingTranslations>>, { state: "ready" }>;
export type PublicUniversitySummary = NonNullable<Awaited<ReturnType<typeof getPublicUniversitySummaryBySlug>>>;

export function acceptedV6UiText(translations: ReadyTranslations, readingLocale: ReadingLocale, maxClaimCount = 20) {
  const collectStrings = (value: unknown, output: Set<string>) => {
    if (typeof value === "string") { if (value.trim()) output.add(value); return; }
    if (Array.isArray(value)) { value.forEach(item => collectStrings(item, output)); return; }
    if (value && typeof value === "object") Object.values(value).forEach(item => collectStrings(item, output));
  };
  const sourceSet = new Set<string>();
  [policyV6Copy("en"), policyV6RecordCopy("en"), policyV6DensityCopy("en"), policyV6ReaderCopy("en"), policyV6InteractionCopy("en"), v6ChangesCopy("en"), universityToolsUi("en"), policyV6RetainedUiSources].forEach(value => collectStrings(value, sourceSet));
  const sources = [
    ...policySupplementsAcceptedUiSources,
    ...Object.values(policyV6Copy("en")), ...Object.values(policyV6RecordCopy("en")),
    ...Object.values(policyV6DensityCopy("en")),
    ...Object.values(policyV6ReaderCopy("en")).filter((value): value is string => typeof value === "string"),
    "Reviewed record", "Source record", "Related university AI policy records", "Reviewed claims", "Official sources", "Official source", "University directory", "University official source", "External government reference", "Official evidence", "Academic Integrity", "Teaching", "Privacy", "Security Review", "Research", "Procurement", "Other", "Last checked", "Access conditions", "Institutional access / licence", "Conditions apply", "Recorded as allowed in the source scope", "View claims", "View all sources", "AI tools & access",
    "Record information, JSON & citation", "Reviewed claim", "Reviewed claims", "Explore",
    "On this page", "At a glance", "Student guide", "Academic integrity", "Coursework", "Exams", "Disclosure", "Data safety", "Approved tools", "More policy information", "About this record", "Scope and transition details", "Site interpretation; official evidence remains in its original language.", "Policy guidance below is in English; official evidence remains in its original language.", "No reviewed student policy snapshot has been published yet.", "Source check and dated evidence", "Check the rule for your school and assignment.", "AI-assisted review", "Review method",
    "Follow your school and course AI rule.", "Harvard guidance points you to your school and course.",
    "Search universities", "Independent · Open access · Not an official university page",
    "AI use guide", "AI use questioned?", "Advice and precautions", "Use in ChatGPT", "Do", "Don't",
    "Evidence ↗", "Close and return", "Student guide", "Academic integrity",
    "AI use questioned?", "Investigation & response", "Possible outcomes", "Review & appeal",
    "The current evidence does not include a verified specific procedure or deadline. Check the applicable university rules.",
    "Site advice", "Source guidance", "Requirement in this scope", "Print or save PDF",
    "Copy detail link", "Link copied", "Outdated or incorrect? Report an issue", "Scope",
    "Guidance is currently in English; original evidence retains its source language.",
    "Official university source", "Reviewed", "Last checked", "Original evidence", "Evidence", "Evidence locator", "Policy change history", "Hash and captured version",
    "{0} official URLs; {1} source attributions and their captured versions retained.",
    "{0} sources · Jump to a source", "Referenced by {0} claim records", "reviewed claims"
  ].filter((value): value is string => typeof value === "string");
  sources.push(...sourceSet);
  const reader = policyV6ReaderCopy("en");
  for (let count = 1; count <= Math.max(1, maxClaimCount); count++) sources.push(reader.sources(count), reader.bindings(count), `${count} reviewed claim${count === 1 ? "" : "s"}`);
  return { ...acceptedReadingUiText(sources, [translations.school, translations.shared]), ...policyV6StaticUiText(readingLocale) };
}

function isStudentGuideTranslated(data: PolicyV6Data | undefined, translations: ReadyTranslations | undefined, readingLocale: ReadingLocale): boolean {
  if (!data?.studentActions || !translations) return false;
  if (readingLocale === "en" || readingLocale === "zh") return true;
  const guide = data.studentActions;
  const bundles = [translations.school, translations.shared];
  const sources = [guide.scope.en, ...guide.do.map(action => action.en), ...guide.dont.map(action => action.en)];
  const usedClaims = new Set([...guide.do, ...guide.dont].flatMap(action => action.claimIds));
  Object.values(guide.procedures).flat().forEach(id => usedClaims.add(id));
  for (const id of usedClaims) {
    const claim = guide.claims[id];
    if (!claim) return false;
    sources.push(claim.text);
    if (claim.scope) sources.push(claim.scope);
    if (claim.deadline?.en) sources.push(claim.deadline.en);
  }
  return sources.every(source => readingTranslation(source, bundles).translated);
}

function acceptedSceneView<T extends { eyebrow?: string; title?: string; guidance?: string; evidenceLabel?: string; scopeDetail?: string; snapshotNotice?: string; sourceUpdate?: { text: string; href: string }; quickGuide?: { scopeNote: string; do: { checks: { text: string }[] }; dont: { checks: { text: string }[] } }; storyCards?: { title: string; summary: string }[] }>(scene: T | undefined, translations: ReadyTranslations): T | undefined {
  if (!scene) return scene;
  const bundles = [translations.school, translations.shared], t = (value: string) => readingTranslation(value, bundles).text;
  return { ...scene,
    ...(scene.eyebrow ? { eyebrow: t(scene.eyebrow) } : {}), ...(scene.title ? { title: t(scene.title) } : {}),
    ...(scene.guidance ? { guidance: t(scene.guidance) } : {}), ...(scene.evidenceLabel ? { evidenceLabel: t(scene.evidenceLabel) } : {}),
    ...(scene.scopeDetail ? { scopeDetail: t(scene.scopeDetail) } : {}), ...(scene.snapshotNotice ? { snapshotNotice: t(scene.snapshotNotice) } : {}),
    ...(scene.sourceUpdate ? { sourceUpdate: { ...scene.sourceUpdate, text: t(scene.sourceUpdate.text) } } : {}),
    ...(scene.quickGuide ? { quickGuide: { ...scene.quickGuide, scopeNote: t(scene.quickGuide.scopeNote), do: { ...scene.quickGuide.do, checks: scene.quickGuide.do.checks.map(check => ({ ...check, text: t(check.text) })) }, dont: { ...scene.quickGuide.dont, checks: scene.quickGuide.dont.checks.map(check => ({ ...check, text: t(check.text) })) } } } : {}),
    ...(scene.storyCards ? { storyCards: scene.storyCards.map(card => ({ ...card, title: t(card.title), summary: t(card.summary) })) } : {})
  };
}

export function isReviewedClaim(reviewState: string): boolean {
  return reviewState === "agent_reviewed" || reviewState === "human_reviewed";
}

type PageQuery = { for?: string | string[]; layout?: string | string[] };

/**
 * All data for one university page, in one place. There is one V6 template with two tiers:
 * published V6 schools (and development V6 previews) render the full tier, from their
 * reviewed bundle, evidence package or composite record; every other catalog school renders
 * the base tier from its public record.
 */
export async function loadUniversityPage(slug: string, locale: Locale, readingLocale: ReadingLocale, pageQuery: PageQuery | undefined) {
  const fullV6 = isPolicyV6Preview(slug, pageQuery?.layout) ||
    (pageQuery?.layout === "v6" && isSelectedGeneralRulesDraft(getLocalV6Bundle(slug, locale)));
  const baseTier = !fullV6;
  // Preserve the pre-existing seven-locale V6 cache only when no complete
  // accepted reading package is selected. New reading locales stay English based.
  const fallbackV6Locale = readingLocale === locale ? locale : "en";
  // Translation hashes bind to the frozen English display export. Keep V6 input
  // language-neutral so pre-existing zh bundles cannot bypass the accepted 32-locale map.
  const v6Input = fullV6 ? getV6PageInput(slug, "en") : undefined;
  const fallbackV6Input = fullV6 && fallbackV6Locale !== "en" ? getV6PageInput(slug, fallbackV6Locale) : undefined;
  const v6PublicSummary = fullV6 && publishedV6Enabled() && (isPublishedV6Slug(slug) || Boolean(v6Input?.bundle || v6Input?.evidence)) ? await getPublicUniversitySummaryBySlug(slug) : undefined;
  const v6Basis = v6PublicSummary ? universityReadingBasis(slug, v6PublicSummary) : undefined;
  const v6TranslationResult = v6Basis && readingLocale !== "en" ? await getReadingTranslations(slug, readingLocale, v6Basis) : undefined;
  const readyV6Translations = v6TranslationResult?.state === "ready" ? v6TranslationResult : undefined;
  const v6StructuredData = (generalRules = false) => v6PublicSummary ? universityPolicyStructuredData(v6PublicSummary, locale, generalRules) : undefined;

  if (v6Input?.bundle || v6Input?.evidence) {
    const [university, rawData, catalog, summaries] = await Promise.all([getCatalogUniversityBySlug(slug), getPolicyV6Data("en", slug), getCatalogUniversities(), getStagedPublicSummaries()]);
    if (!university) notFound();
    const v6Requirements = await v6DisplayRequirements(slug, v6PublicSummary).catch(() => undefined);
    const completeV6 = Boolean(readyV6Translations && v6Requirements && readingDisplayRequirementsComplete(v6Requirements.requirements, readyV6Translations.school, readyV6Translations.shared, v6Requirements.sourceScopeComplete));
    const displayV6 = completeV6 ? readyV6Translations : undefined;
    const fallbackData = displayV6 ? undefined : fallbackV6Locale === "en" ? rawData : await getPolicyV6Data(fallbackV6Locale, slug);
    const data = displayV6 ? { ...readingDisplayView(rawData, displayV6, readingLocale), locale, readingLocale, studentGuideTranslated: isStudentGuideTranslated(rawData, displayV6, readingLocale) } : fallbackData ?? rawData;
    const common = {
      university, data, locale,
      sharedUiText: displayV6 ? acceptedV6UiText(displayV6, readingLocale, Object.keys(rawData.studentActions?.claims ?? {}).length) : policyV6StaticUiText(readingLocale),
      relatedUniversities: selectRelatedUniversities(slug, catalog, summaries, 4, true)
    };
    if (v6Input.bundle) {
      const view = displayV6 ? readingDisplayView(v6Input.bundle, displayV6, readingLocale) : fallbackV6Input?.bundle ?? v6Input.bundle;
      // Some accepted translations repeat the English label verbatim. Only use
      // the same release's localized title, never a different claim or summary.
      if (displayV6 && readingLocale === "zh" && fallbackV6Input?.bundle?.school.fingerprint === view.school.fingerprint) {
        const labels = fallbackV6Input.bundle.topicLabels;
        const title = (topic: PolicyV6Data["schools"][number]["topics"][number]) => {
          const label = labels[topic.key];
          return label?.en === topic.title && !/[\u3400-\u9fff]/.test(topic.title) && /[\u3400-\u9fff]/.test(label.zh)
            ? { ...topic, title: label.zh } : topic;
        };
        common.data = { ...data, schools: data.schools.map(school => school.slug === slug
          ? { ...school, topics: school.topics.map(title), additionalTopics: school.additionalTopics.map(title) } : school) };
      }
      return { kind: "bundle" as const, ...common, view, structuredData: v6StructuredData(hasGeneralRulesNotice(view)) };
    }
    const evidence = displayV6 ? readingDisplayView(v6Input.evidence!, displayV6, readingLocale) : fallbackV6Input?.evidence ?? v6Input.evidence!;
    return { kind: "evidence" as const, ...common, evidence, structuredData: v6StructuredData() };
  }

  const [university, rawPublicSummary, loadedSnapshot] = await Promise.all([
    getCatalogUniversityBySlug(slug),
    getPublicUniversitySummaryBySlug(slug),
    getLoadedPolicySnapshotBySlug(slug)
  ]);
  if (!university || !rawPublicSummary) notFound();
  const summaryBasis = universityReadingBasis(slug, rawPublicSummary);
  const translationResult = readingLocale !== "en" && summaryBasis ? await getReadingTranslations(slug, readingLocale, summaryBasis) : undefined;
  const readyTranslations = translationResult?.state === "ready" ? translationResult : undefined;
  const publicSummary = readyTranslations ? readingSummaryView(rawPublicSummary, readyTranslations) : rawPublicSummary;
  const displaySnapshot = readyTranslations && loadedSnapshot ? readingDisplayView(loadedSnapshot, readyTranslations, readingLocale) : loadedSnapshot;
  const displayName = getLocalizedInstitutionName(university.slug, university.name, locale);
  const publicJsonUrl = publicSummary.apiUrl ?? new URL(getPublicJsonUrl(slug), publicSummary.canonicalUrl).toString();
  const draftPreview = isCandidateRepairPreview(slug);
  const reviewedClaims = rawPublicSummary.claims.filter(claim => draftPreview || isReviewedClaim(claim.reviewState));
  // Keep raw claims for every fingerprint, eligibility and evidence decision;
  // only the visible claim prose uses the accepted display view.
  const displayReviewedClaims = readyTranslations ? readingDisplayView(reviewedClaims, readyTranslations, readingLocale) : reviewedClaims;
  const strongSnapshot = isStrongStudentSnapshot(loadedSnapshot);
  const rawLabData = bindPolicyV6ReadingEvidence(await getPolicyV6Data("en", slug), reviewedClaims);
  const labRequirements = readyTranslations ? await v6DisplayRequirements(slug, rawPublicSummary).catch(() => undefined) : undefined;
  const displayLabTranslations = readyTranslations && labRequirements && readingDisplayRequirementsComplete(labRequirements.requirements, readyTranslations.school, readyTranslations.shared, labRequirements.sourceScopeComplete) ? readyTranslations : undefined;
  const legacyLabData = fallbackV6Locale !== "en" && !displayLabTranslations ? bindPolicyV6ReadingEvidence(await getPolicyV6Data(fallbackV6Locale, slug), reviewedClaims) : undefined;
  const labData = displayLabTranslations && rawLabData ? { ...readingDisplayView(rawLabData, displayLabTranslations, readingLocale), locale, readingLocale, studentGuideTranslated: isStudentGuideTranslated(rawLabData, displayLabTranslations, readingLocale) } : legacyLabData ?? rawLabData;
  const role = isStudentOnlyPolicyPage(slug) ? "student" : normalizeStudentSnapshotRole(pageQuery?.for);

  const pilotSlug = isIndexRecoveryPilotSlug(slug) ? slug : undefined;
  const pilotContent = pilotSlug ? indexRecoveryPilotContent[pilotSlug] : undefined;
  const pilotClaimsSummary = pilotContent?.claimsSummary && !strongSnapshot && hasCurrentIndexRecoveryBasis(slug, rawPublicSummary.claims) ? pilotContent.claimsSummary : undefined;
  const originalPolicyScene = getPolicyScenePilot(slug, rawPublicSummary.claims, strongSnapshot, Boolean(pilotClaimsSummary), { isPreview: isPublishedPolicyReferencePage(slug) });
  const v6School = labData?.schools.find(s => s.slug === slug);
  const sceneLocale = readyTranslations ? "en" : locale;
  // Base tier never shows V6 scene art; an existing reviewed record scene stays.
  const basePolicyScene = fullV6 && v6School ? getPolicyV6IllustratedScene(v6School, sceneLocale) ?? originalPolicyScene : originalPolicyScene;
  const policyScene = readyTranslations ? acceptedSceneView(basePolicyScene, readyTranslations) : basePolicyScene;
  // Without an accepted package the reviewed static V6 labels still apply (as in the compact guide).
  const readingUiText = readyTranslations ? acceptedV6UiText(readyTranslations, readingLocale, reviewedClaims.length) : policyV6StaticUiText(readingLocale);
  // Record framework labels follow the page language even when the record itself is English.
  const referenceUi = (value: string) => readingUiText[value] ?? translatePolicyReferenceUi(value, locale);

  const claimGroups = (pilotContent || policyScene?.studentFirst)
    ? strongSnapshot ? groupReviewedClaimsBySnapshotDimensions(reviewedClaims, loadedSnapshot.snapshot) : groupReviewedClaimsByClaimType(reviewedClaims)
    : undefined;
  const displayClaimGroups = claimGroups?.map(group => ({ ...group, claims: group.claims.map(claim => displayReviewedClaims.find(item => item.id === claim.id) ?? claim) }));
  // The claim cards hold the one full copy of each quotation; topic evidence shows excerpts.
  const cardClaimGroups = reviewedClaims.length ? displayClaimGroups ?? groupReviewedClaimsByClaimType(displayReviewedClaims) : undefined;
  if (cardClaimGroups) registerClaimCardTexts(cardClaimGroups.flatMap(group => group.claims));

  const relatedUniversities = selectRelatedUniversities(slug, await getCatalogUniversities(), await getStagedPublicSummaries(), 4, true);
  // Same decision as robots, hreflang and the sitemap; it also tells the switcher which
  // languages are content URLs here (the rest are UI preferences, lib/content-locales.ts).
  // Every index locale is declared (a full V6 school's registry can name languages other than its
  // country's), so the switcher links exactly the native pages isNativeSchoolLocale keeps.
  const indexLocales = await universityReadingIndexLocales(slug, summaryBasis ?? { recordSha256: "", originalEvidenceSha256: "" }, rawPublicSummary).catch(() => []);
  const switcherLocales = [...new Set([...schoolSwitcherLocales(university, indexLocales), ...indexLocales])];
  const tierNotice = baseTier ? (await getPublicReadingUiText(readingLocale, [POLICY_V6_BASE_TIER_NOTICE]))[POLICY_V6_BASE_TIER_NOTICE] : undefined;
  const toolRecords = isPublishedUniversityAiToolsModule(slug)
    ? readyTranslations ? readingDisplayView(await getUniversityToolRecords(rawPublicSummary), readyTranslations, readingLocale) : await getUniversityToolRecords(publicSummary)
    : undefined;

  return {
    kind: "record" as const,
    slug, locale, readingLocale, fullV6, baseTier, draftPreview, role,
    roleSwitch: pageQuery !== undefined,
    university, displayName, publicSummary, publicJsonUrl, loadedSnapshot, displaySnapshot, strongSnapshot,
    reviewedClaims, displayReviewedClaims, cardClaimGroups, pilotClaimsSummary,
    labData, v6School, readingUiText, referenceUi,
    policyScene, referenceScene: policyScene ? preparePolicyReferenceScene(policyScene) : undefined,
    compactPolicyPilot: Boolean(policyScene?.quickGuide),
    showSupplements: approvedPolicySupplementSlugs().includes(slug) && (!fullV6 || slug === "harvard-university"),
    toolRecords, relatedUniversities, switcherLocales, tierNotice,
    structuredData: v6StructuredData() ?? await recordStructuredData(slug, publicSummary, rawPublicSummary, displayName, publicJsonUrl, reviewedClaims.length, strongSnapshot ? loadedSnapshot.snapshot.summary : undefined)
  };
}

export type UniversityRecordPageModel = Extract<Awaited<ReturnType<typeof loadUniversityPage>>, { kind: "record" }>;

/** Base-tier structured data: the record as a dataset with its public JSON distribution. */
async function recordStructuredData(slug: string, publicSummary: PublicUniversitySummary, rawPublicSummary: PublicUniversitySummary, displayName: string, publicJsonUrl: string, reviewedClaimCount: number, strongSnapshotSummary: string | undefined) {
  const pilotSlug = isIndexRecoveryPilotSlug(slug) ? slug : undefined;
  const description = (pilotSlug
    ? buildIndexRecoveryDescription({
        slug,
        basisVerified: hasCurrentIndexRecoveryBasis(slug, rawPublicSummary.claims),
        strongSnapshotSummary,
        reviewedClaimCount,
        officialSourceCount: publicSummary.officialSources.length
      })
    : undefined) ?? buildCitationSummary(displayName, publicSummary, publicJsonUrl, reviewedClaimCount);
  const url = publicSummary.publicPageUrl ?? publicSummary.canonicalUrl;
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: publicSummary.citationTitle,
    description,
    url,
    dateModified: pilotSlug ? (await getIndexRecoveryLastModified(slug)).toISOString() : publicSummary.lastChangedAt ?? publicSummary.lastCheckedAt,
    isPartOf: { "@type": "WebSite", name: "University AI Policy Tracker", url: getAbsoluteSiteUrl("/") },
    mainEntity: {
      "@type": "Dataset",
      name: publicSummary.citationTitle,
      description,
      url,
      license: "https://creativecommons.org/licenses/by/4.0/",
      isAccessibleForFree: true,
      creator: { "@type": "Organization", name: "University AI Policy Tracker", url: getAbsoluteSiteUrl("/") },
      distribution: { "@type": "DataDownload", name: `${publicSummary.entity.name} public JSON record`, encodingFormat: "application/json", contentUrl: publicJsonUrl }
    }
  };
}

function buildCitationSummary(displayName: string, summary: PublicUniversitySummary, publicJsonUrl: string, reviewedClaimCount: number): string {
  const update = summary.lastCheckedAt
    ? ` Last checked ${new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(summary.lastCheckedAt))}.`
    : "";
  return `${displayName} AI policy record with ${reviewedClaimCount} reviewed claim${reviewedClaimCount === 1 ? "" : "s"} from ${summary.officialSources.length} official source${summary.officialSources.length === 1 ? "" : "s"}.${update} Public JSON: ${publicJsonUrl}.`;
}
