import { v6Sections } from "@/lib/policy-v6-visibility";
import { Fragment, type ReactNode } from "react";
import { policyV6ClientData } from "@/lib/policy-v6-client-data";
import { PolicyV6Changes } from "@/components/policy-v6-changes";
import { UniversityHomepageMark } from "@/components/university-homepage-mark";
import { PolicyV6HeldRecords } from "@/components/policy-v6-held-records";
import { PolicyV6RecordLinks } from "@/components/policy-v6-record-links";
import { PolicyV6HeaderLocation } from "@/components/policy-v6-header-location";
import { getPolicyV6UniversityTitle } from "@/lib/policy-v6-university-title";
import { PolicyV6Sources } from "@/components/policy-v6-sources";
import { v6SourceMetadataByUrl } from "@/lib/v6-source-metadata";
import { PolicyV6ClaimGroups } from "@/components/policy-v6-claim-groups";
import { policyV6AgentReviewLabel } from "@/lib/policy-v6-review";
import { PolicyV6RecordTopics } from "@/components/policy-v6-record-topics";
import { PolicyV6Provider, PolicyV6Actions, PolicyV6Intro, PolicyV6BeforeTools, PolicyV6ChecklistFaq, PolicyV6Faq } from "@/components/policy-v6";
import { buildPolicyAnalysisProfile } from "@/lib/policy-analysis";
import { isPublishedUniversityAiToolsModule } from "@/lib/policy-reference-preview";
import { PolicySupplements } from "@/components/policy-supplements";
import { UniversityAiTools, supportedTools } from "@/components/university-ai-tools";
import { PolicyReferenceLayout, PolicyReferenceHero, PolicyReferenceReview } from "@/components/policy-reference-layout";
import { PolicyReferenceInteractions } from "@/components/policy-reference-interactions";
import { EntityHeader } from "@/components/entity-header";
import { PolicySceneStory } from "@/components/policy-scene-story";
import { PolicySceneGallery } from "@/components/policy-quick-guide";
import { JsonLd } from "@/components/json-ld";
import { MetaLabel } from "@/components/meta-label";
import { StudentPolicySnapshot } from "@/components/student-policy-snapshot";
import { DocumentLink as Link } from "@/components/document-link";
import { RelatedUniversities } from "@/components/related-universities";
import { PageReadingLocales } from "@/components/page-reading-locales";
import { formatSnapshotHash } from "@/lib/snapshot-hash";
import { countEvidenceSupport, evidenceSupportLabel, formatEvidenceSupport } from "@/lib/evidence-support";
import { POLICY_V6_BASE_TIER_NOTICE } from "@/lib/policy-v6-tier";
import type { UniversityRecordPageModel } from "@/lib/university-page-data";

type Props = { page: UniversityRecordPageModel };

/**
 * The V6 template for a composite record: full-tier V6 schools without a bundle, and every base-tier school.
 * Call it and its sections as functions, not as JSX components: localized routes translate the returned
 * element tree (lib/surface-localization.tsx), and that walk does not render components.
 */
export function UniversityRecordPage({ page }: Props) {
  const { slug, labData, readingUiText } = page;
  const sections = labData ? v6Sections(labData, page.displayReviewedClaims.length) : undefined;
  const Provider = labData
    ? function PolicyV6PageProvider({ children }: { children: ReactNode }) {
        return <PolicyV6Provider data={policyV6ClientData(labData)} sharedUiText={readingUiText}>{children}</PolicyV6Provider>;
      }
    : Fragment;
  return (
    <main className="page-shell page-shell--wide policy-reference" data-ui-experience="compact-evidence" data-policy-layout="v6" data-policy-tier={page.baseTier ? "base" : "full"}>
      {page.switcherLocales ? <PageReadingLocales path={`/universities/${slug}`} locales={page.switcherLocales} /> : null}
      <JsonLd data={page.structuredData} />
      <Provider>
        <PolicyReferenceLayout changes uiLab sections={sections} studentActions={sections?.checklist} enabled locale={page.locale} sharedUiText={readingUiText} claimsOnly={false} tools={supportedTools(page.toolRecords ?? [], page.draftPreview).length > 0} supplements={page.showSupplements}>
          {page.draftPreview ? <aside data-i18n="preserve" role="status">LOCAL CANDIDATE PREVIEW — pending review; not published. All evidence remains in its original language.</aside> : null}
          {RecordHeader({ page })}
          {page.baseTier ? <p className="policy-v6-tier-notice" role="note" data-i18n="preserve" lang={page.tierNotice ? page.readingLocale : "en"}>{page.tierNotice ?? POLICY_V6_BASE_TIER_NOTICE}</p> : null}
          <PolicyV6Intro />
          {RecordGuide({ page })}
          <PolicyV6BeforeTools />
          {page.toolRecords ? <UniversityAiTools uiLab={page.fullV6} draftPreview={page.draftPreview} locale={page.locale} sharedUiText={readingUiText} records={page.toolRecords} /> : null}
          <PolicyV6ChecklistFaq includeFaq={false} />
          {page.showSupplements ? <PolicySupplements slug={slug} locale={page.locale} claims={page.displayReviewedClaims} sharedUiText={page.readingLocale === page.locale ? undefined : readingUiText} /> : null}
          <PolicyReferenceInteractions />
          <PolicyV6Changes hasClaims={sections?.claims} slug={slug} recordSha256={page.v6School?.fingerprint} locale={page.locale} sharedUiText={readingUiText} />
          {sections?.claims !== false ? RecordClaims({ page }) : null}
          <PolicyV6HeldRecords slug={slug} locale={page.locale} sharedUiText={readingUiText} />
          {RecordSources({ page })}
          {page.relatedUniversities?.length ? <RelatedUniversities universities={page.relatedUniversities} locale={page.locale} localizeUi uiLab sharedUiText={readingUiText} /> : null}
          {RecordInfo({ page })}
          <p className="policy-reference-print-note">Saved from University AI Policy Tracker. This record summarizes the cited sources; it is not an official university statement or assessment permission. Source and review dates are listed above. Hashes identify retained content, not authorization.</p>
          <PolicyV6Faq hasClaims={sections?.claims} />
        </PolicyReferenceLayout>
      </Provider>
    </main>
  );
}

function RecordHeader({ page }: Props) {
  const { slug, university, locale, readingUiText } = page;
  return (
    <EntityHeader
      actions={<div id="v6-header-actions"><PolicyV6Actions /></div>}
      leading={<UniversityHomepageMark slug={slug} name={page.displayName} locale={locale} />}
      eyebrow={<PolicyV6HeaderLocation region={university.region} country={university.country} checkedAt={page.publicSummary.lastCheckedAt} changedAt={page.publicSummary.lastChangedAt} locale={locale} sharedUiText={readingUiText} />}
      metadata={page.fullV6 ? undefined : <MetaLabel label="Ranking">{formatRanking(university.rankings)}</MetaLabel>}
      title={<span data-i18n="preserve">{getPolicyV6UniversityTitle(slug, page.displayName)}</span>}
    />
  );
}

/** Reviewed record scene, student snapshot and V6 topics. */
function RecordGuide({ page }: Props) {
  const { slug, locale, policyScene, referenceScene, readingUiText } = page;
  return <>
    {policyScene ? <PolicyReferenceHero uiLab={page.fullV6} scene={policyScene} locale={locale} sharedUiText={readingUiText} tools={isPublishedUniversityAiToolsModule(slug)} supplements={page.showSupplements} /> : null}
    {policyScene && !page.compactPolicyPilot && !page.fullV6 ? <PolicySceneStory scene={policyScene} /> : null}
    {page.draftPreview ? <section id="candidate-analysis" data-i18n="preserve"><h2>Candidate analysis (pending review)</h2>{buildPolicyAnalysisProfile(page.publicSummary).dimensions.map(d => <article key={d.key}><h3>{d.key}: {d.status}</h3><p>{d.summary}</p></article>)}</section> : null}
    {page.draftPreview && page.displaySnapshot ? <section id="candidate-snapshot" data-i18n="preserve"><h2>Candidate student summary (needs review)</h2><p>{page.displaySnapshot.snapshot.summary}</p>{page.displaySnapshot.snapshot.dimensions.map(d => <article key={d.key}><h3>{d.key}: {d.status}</h3><p>{d.summary}</p>{d.basis.claimIds.map(id => <a key={id} href={`#claim-${id}`}>{id} </a>)}</article>)}</section> : null}
    {page.strongSnapshot ? (
      <StudentPolicySnapshot
        claims={page.displayReviewedClaims}
        entitySlug={slug}
        locale={locale}
        role={page.role}
        scene={referenceScene}
        snapshot={page.displaySnapshot!.snapshot}
        guidanceInHero
        uiLab
        roleSwitch={page.roleSwitch}
      />
    ) : null}
    {page.labData ? <PolicyV6RecordTopics data={page.labData} additionalOnly={page.strongSnapshot} sharedUiText={readingUiText} /> : null}
    {policyScene?.quickGuide && !page.strongSnapshot && !page.fullV6 ? <PolicySceneGallery scene={referenceScene!} locale={locale} /> : null}
  </>;
}

function RecordClaims({ page }: Props) {
  const { referenceUi, reviewedClaims, policyScene } = page;
  return (
    <section className={`student-record-section${page.compactPolicyPilot ? " student-record-section--compact" : ""}`} id="claims">
      <div className="section-heading">
        <div>
          <p className="student-policy__eyebrow">{referenceUi("Reviewed record")}</p>
          <h2>{referenceUi("Reviewed claims")}</h2>
        </div>
        <p>{page.draftPreview ? `${reviewedClaims.length} candidate claims (needs review)` : referenceUi(`${reviewedClaims.length} reviewed claim${reviewedClaims.length === 1 ? "" : "s"}`)}</p>
      </div>
      {page.pilotClaimsSummary && !page.compactPolicyPilot ? (
        <div className="index-recovery-summary">
          <p>{page.pilotClaimsSummary.summary}</p>
          <p className="muted">
            Summary of the {reviewedClaims.length} agent-reviewed claims in
            this record, with their original scope. No student policy
            snapshot has been published for this university yet, and this
            summary is not an official university statement.
          </p>
        </div>
      ) : null}
      {policyScene?.sourceUpdate ? <aside id="current-source-supplement" className="policy-source-update" aria-label="Current official source supplement">
        <p>{policyScene.sourceUpdate.text}</p>
        <a href={policyScene.sourceUpdate.href} target="_blank" rel="noopener noreferrer">Read the current official source →</a>
      </aside> : null}
      {page.cardClaimGroups
        ? <PolicyV6ClaimGroups entitySlug={page.slug} groups={page.cardClaimGroups} locale={page.locale} sharedUiText={page.readingUiText} detailed={page.baseTier} />
        : <p className="notice-card">{referenceUi("No reviewed claims are published for this record yet.")}</p>}
    </section>
  );
}

function RecordSources({ page }: Props) {
  const { referenceUi, publicSummary } = page;
  return (
    <section className={`student-record-section${page.compactPolicyPilot ? " student-record-section--compact" : ""}`} id="sources">
      <div className="section-heading">
        <div>
          <p className="student-policy__eyebrow">{referenceUi("Source record")}</p>
          <h2>{referenceUi("Official sources")}</h2>
        </div>
        <p>{referenceUi(`${publicSummary.officialSources.length} source${publicSummary.officialSources.length === 1 ? "" : "s"}`)}</p>
      </div>
      <PolicyV6Sources sources={publicSummary.officialSources} metadata={v6SourceMetadataByUrl(page.slug)} slug={page.slug} locale={page.locale} sharedUiText={page.readingUiText} />
    </section>
  );
}

function RecordInfo({ page }: Props) {
  const { slug, locale, referenceUi, publicSummary, loadedSnapshot, readingUiText } = page;
  return (
    <section className="student-record-info" id="record-info">
      <details>
        <summary>{referenceUi("Record information, JSON & citation")}</summary>
        <div className="student-record-info__body">
          <div className="tag-row" id="snapshot-scope">
            <MetaLabel label={referenceUi("Review")}>
              {page.v6School?.v6ReviewState === "agent_reviewed" ? <span className="policy-v6-review" data-v6-review-state="agent_reviewed">{policyV6AgentReviewLabel(locale)}</span> : <PolicyReferenceReview state={publicSummary.reviewState} locale={locale} sharedUiText={readingUiText} />}
            </MetaLabel>
            <MetaLabel label={evidenceSupportLabel(locale, readingUiText)}>
              {formatEvidenceSupport(countEvidenceSupport(page.reviewedClaims.flatMap(claim => claim.evidence)), locale)}
            </MetaLabel>
            <MetaLabel label={referenceUi("Snapshot status")}>
              {referenceUi(loadedSnapshot?.validation.effectiveStatus ?? "Not published")}
            </MetaLabel>
            {loadedSnapshot ? (
              <MetaLabel label={referenceUi("Snapshot hash")}>
                <span className="hash-value" title={loadedSnapshot.snapshot.basisFingerprint}>
                  {formatSnapshotHash(loadedSnapshot.snapshot.basisFingerprint)}
                </span>
              </MetaLabel>
            ) : null}
            <MetaLabel label={referenceUi("JSON")}>
              <a data-analytics-entity-slug={slug} data-analytics-event="record_public_json_click" href={page.publicJsonUrl}>
                {referenceUi("Public JSON")}
              </a>
            </MetaLabel>
          </div>
          <PolicyV6RecordLinks slug={slug} locale={locale} />
          <p><a href="https://github.com/SciWhite/university-ai-policy-tracker/issues/new" target="_blank" rel="noopener noreferrer">{locale === "zh" ? "发现过期或错误政策？报告问题" : "Outdated or incorrect policy? Report an issue"} ↗</a></p>
          <p className="student-record-info__citation">
            <strong>{referenceUi("Citation")}:</strong> {publicSummary.suggestedCitation}
          </p>
          <p className="muted">
            {referenceUi("Original university source language remains canonical. This tracker is not an official university statement.")}
          </p>
          <Link className="site-action" href={`/changes/${slug}`}>
            {referenceUi("Open change log")}
          </Link>
        </div>
      </details>
    </section>
  );
}

function formatRanking(rankings: Array<{ systemId: string; systemName: string; rankingYear: number | string; rankText: string }>): string {
  const ranking = rankings.find(item => item.systemId === "qs") ?? rankings[0];
  return ranking ? `${ranking.systemName} ${ranking.rankingYear}: ${ranking.rankText}` : "Not listed";
}
