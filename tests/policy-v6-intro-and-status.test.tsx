import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import React, { Children, cloneElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PolicyV6Provider,
  PolicyV6Intro,
  PolicyV6BeforeTools,
} from "../apps/web/components/policy-v6";
import { PolicyV6Changes } from "../apps/web/components/policy-v6-changes";
import { PolicyV6RecordTopics } from "../apps/web/components/policy-v6-record-topics";
import { PolicyV6BundlePage } from "../apps/web/components/policy-v6-bundle-page";
import { PolicyV6BundlePageLegacy } from "../apps/web/components/policy-v6-bundle-page-legacy";
import { PolicyV6LocalPage } from "../apps/web/components/policy-v6-local-page";
import { policyV6StatusTone } from "../apps/web/lib/policy-v6-status";
import { getPolicyV6Data, type LabTopic, type PolicyV6Data } from "../apps/web/lib/policy-v6";
import { policyV6ClientData } from "../apps/web/lib/policy-v6-client-data";
import { publishedV6Bundle, publishedV6Evidence } from "../apps/web/lib/policy-v6-published";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

function renderPageWithoutAsyncChanges(element: ReactNode): string {
  const strip = (node: ReactNode): ReactNode => {
    if (!isValidElement(node)) return node;
    if (node.type === PolicyV6Changes) return null;
    const props = node.props as { children?: ReactNode };
    if (props.children === undefined) return node;
    return cloneElement(node, {}, ...Children.toArray(props.children).map(strip));
  };
  return renderToStaticMarkup(strip(element));
}

const originalPublishedFlag = process.env.UAPT_V6_PUBLISHED_PAGES;
before(() => {
  process.env.UAPT_V6_PUBLISHED_PAGES = "1";
});
after(() => {
  if (originalPublishedFlag === undefined) delete process.env.UAPT_V6_PUBLISHED_PAGES;
  else process.env.UAPT_V6_PUBLISHED_PAGES = originalPublishedFlag;
});

function syntheticTopic(key: string, status: string, label: string): LabTopic {
  return {
    key,
    title: key,
    status,
    statusLabel: label,
    summary: `Summary for ${key}`,
    scope: "University-wide",
    basisKind: "record_analysis",
    actions: [],
    sources: [],
    claims: [],
  };
}

function syntheticV6Data(topics: LabTopic[], overrides: Partial<PolicyV6Data> = {}): PolicyV6Data {
  return {
    locale: "en",
    currentSlug: "synthetic-university",
    schools: [
      {
        slug: "synthetic-university",
        name: "Synthetic University",
        checkedAt: "2026-10-12",
        fingerprint: "a".repeat(64),
        revision: "synthetic-r1",
        snapshotStatus: "not_available",
        newReviewPending: false,
        reviewedClaimCount: 0,
        heldClaims: [],
        topics,
        additionalTopics: [],
      },
    ],
    ...overrides,
  };
}

test("V6 status tone maps real shortcut, badge and popover statuses consistently", () => {
  const expectedTones: Array<[string, "allowed" | "caution" | "prohibited" | "neutral"]> = [
    ["allowed", "allowed"],
    ["recommended", "allowed"],
    ["conditionally_allowed", "caution"],
    ["restricted", "caution"],
    ["required", "caution"],
    ["unclear", "caution"],
    ["blocked", "prohibited"],
    ["not_mentioned", "neutral"],
    ["insufficient_public_evidence", "neutral"],
    ["unavailable", "neutral"],
    ["not_found", "neutral"],
  ];
  for (const [status, tone] of expectedTones) {
    assert.equal(policyV6StatusTone(status), tone, status);
    assert.equal(policyV6StatusTone(status, "imperial-college-london"), tone, `${status} with slug`);
  }

  // Exercise the 4 reading-layout shortcuts + card badges + popovers with real statuses.
  const readingTopics = [
    syntheticTopic("coursework", "restricted", "Restricted"),
    syntheticTopic("disclosure", "recommended", "Recommended"),
    syntheticTopic("privacy_data", "blocked", "Blocked"),
    syntheticTopic("approved_tools", "allowed", "Allowed in this scope"),
    syntheticTopic("exams", "conditionally_allowed", "Conditional"),
    syntheticTopic("research_publication", "required", "Required"),
    syntheticTopic("academic_integrity", "unclear", "Unclear"),
    syntheticTopic("teaching_guidance", "not_mentioned", "Not mentioned"),
    syntheticTopic("security_procurement", "insufficient_public_evidence", "Insufficient public evidence"),
  ];
  const data = syntheticV6Data(readingTopics);
  const html = renderToStaticMarkup(
    <PolicyV6Provider data={policyV6ClientData(data)} readingLayout>
      <PolicyV6Intro />
      <PolicyV6RecordTopics data={data} readingLayout />
    </PolicyV6Provider>,
  );

  const shortcutTones = [
    ["coursework", "caution"],
    ["disclosure", "allowed"],
    ["privacy_data", "prohibited"],
    ["approved_tools", "allowed"],
  ] as const;
  for (const [key, tone] of shortcutTones) {
    assert.match(
      html,
      new RegExp(`href="#snapshot-${key}"[^>]*>[\\s\\S]*?<small data-policy-tone="${tone}">`),
      `shortcut ${key} should have tone ${tone}`,
    );
  }

  for (const topic of readingTopics) {
    const tone = policyV6StatusTone(topic.status);
    assert.match(
      html,
      new RegExp(
        `id="snapshot-${topic.key}"[\\s\\S]*?class="student-snapshot-card__status" data-policy-tone="${tone}"`,
      ),
      `badge for ${topic.key} (${topic.status}) should have tone ${tone}`,
    );
    assert.match(
      html,
      new RegExp(
        `id="snapshot-evidence-${topic.key}"[\\s\\S]*?class="policy-v6-popoverStatus" data-policy-tone="${tone}"`,
      ),
      `popover for ${topic.key} (${topic.status}) should have tone ${tone}`,
    );
  }

  // Missing shortcut topic falls back to unclear -> caution.
  const partialData = syntheticV6Data([
    syntheticTopic("coursework", "conditionally_allowed", "Conditional"),
  ]);
  const partialHtml = renderToStaticMarkup(
    <PolicyV6Provider data={policyV6ClientData(partialData)} readingLayout>
      <PolicyV6Intro />
    </PolicyV6Provider>,
  );
  assert.match(
    partialHtml,
    /href="#snapshot-privacy_data"[^>]*>[\s\S]*?<small data-policy-tone="caution">/,
  );
});

test("PolicyV6Intro omits #v6-submission-guide on base-tier pages and keeps it when compact or fallback guide exists", async () => {
  const baseData = await getPolicyV6Data("en", "aarhus-university");
  assert.equal(baseData.baseTier, true);
  assert.equal(baseData.studentActionsPilot, undefined);

  const baseDefaultHtml = renderToStaticMarkup(
    <PolicyV6Provider data={policyV6ClientData(baseData)}>
      <PolicyV6Intro />
      <PolicyV6BeforeTools />
    </PolicyV6Provider>,
  );
  assert.equal(baseDefaultHtml.includes('href="#v6-submission-guide"'), false);
  assert.equal(baseDefaultHtml.includes('id="v6-submission-guide"'), false);

  const baseExplicitHtml = renderToStaticMarkup(
    <PolicyV6Provider data={policyV6ClientData(baseData)}>
      <PolicyV6Intro hasSubmissionGuide={Boolean(baseData.studentActionsPilot)} />
      <PolicyV6BeforeTools />
    </PolicyV6Provider>,
  );
  assert.equal(baseExplicitHtml.includes('href="#v6-submission-guide"'), false);
  assert.equal(baseExplicitHtml.includes('id="v6-submission-guide"'), false);

  // Full-tier record school renders both the intro link and the compact guide target.
  const fullData = await getPolicyV6Data("en", "massachusetts-institute-of-technology");
  assert.equal(fullData.studentActionsPilot, true);
  assert.ok(fullData.studentActions);
  const fullHtml = renderToStaticMarkup(
    <PolicyV6Provider data={policyV6ClientData(fullData)}>
      <PolicyV6Intro hasSubmissionGuide={Boolean(fullData.studentActionsPilot)} />
      <PolicyV6BeforeTools />
    </PolicyV6Provider>,
  );
  assert.equal(fullHtml.includes('href="#v6-submission-guide"'), true);
  assert.equal(fullHtml.includes('id="v6-submission-guide"'), true);

  // Fallback control: pilot enabled with absent/stale guide renders fallback section with id="v6-submission-guide".
  const fallbackData: PolicyV6Data = { ...fullData, studentActions: undefined };
  const fallbackHtml = renderToStaticMarkup(
    <PolicyV6Provider data={policyV6ClientData(fallbackData)}>
      <PolicyV6Intro hasSubmissionGuide={Boolean(fallbackData.studentActionsPilot)} />
      <PolicyV6BeforeTools />
    </PolicyV6Provider>,
  );
  assert.equal(fallbackHtml.includes('href="#v6-submission-guide"'), true);
  assert.equal(fallbackHtml.includes('id="v6-submission-guide"'), true);
  assert.equal(fallbackHtml.includes("The guidance basis needs updating."), true);
});

test("PolicyV6BundlePage gates #v6-submission-guide for compact guides, public reference guides, and drifted guides", async () => {
  const slug = "universite-paris-saclay";
  const view = publishedV6Bundle(slug, "en");
  const data = await getPolicyV6Data("en", slug);
  assert.ok(view && view.studentActions && view.publicReferenceGuide);
  const university = {
    slug,
    name: view.school.name,
    region: "Paris-Saclay",
    country: "France",
  };

  // Compact guide path: both intro link and compact guide target exist.
  const compactHtml = renderPageWithoutAsyncChanges(
    PolicyV6BundlePage({
      university,
      data,
      view,
      locale: "en",
      relatedUniversities: [],
    }),
  );
  assert.equal(compactHtml.includes('href="#v6-submission-guide"'), true);
  assert.equal(compactHtml.includes('id="v6-submission-guide"'), true);

  // Publicly linked reference-guide alternative: target exists even without studentActionsPilot.
  const refGuideView = { ...view, studentActions: undefined };
  const refGuideData: PolicyV6Data = {
    ...data,
    studentActions: undefined,
    studentActionsPilot: undefined,
  };
  const refGuideHtml = renderPageWithoutAsyncChanges(
    PolicyV6BundlePage({
      university,
      data: refGuideData,
      view: refGuideView,
      locale: "en",
      relatedUniversities: [],
    }),
  );
  assert.equal(refGuideHtml.includes('href="#v6-submission-guide"'), true);
  assert.equal(refGuideHtml.includes('id="v6-submission-guide"'), true);

  // Drifted local reference guide on a published view: PolicyV6PublicClaimGuide returns null, so intro omits link.
  const driftedView = {
    ...view,
    studentActions: undefined,
    publicReferenceGuide: undefined,
    claimDispositions: undefined,
    localReferenceGuide: view.publicReferenceGuide,
    school: { ...view.school, fingerprint: "drift" },
  };
  const driftedHtml = renderPageWithoutAsyncChanges(
    PolicyV6BundlePage({
      university,
      data: refGuideData,
      view: driftedView,
      locale: "en",
      relatedUniversities: [],
    }),
  );
  assert.equal(driftedHtml.includes('href="#v6-submission-guide"'), false);
  assert.equal(driftedHtml.includes('id="v6-submission-guide"'), false);

  // Neither reference guide nor studentActionsPilot: no target and no intro link.
  const noGuideView = {
    ...view,
    studentActions: undefined,
    publicReferenceGuide: undefined,
    localReferenceGuide: undefined,
  };
  const noGuideHtml = renderPageWithoutAsyncChanges(
    PolicyV6BundlePage({
      university,
      data: refGuideData,
      view: noGuideView,
      locale: "en",
      relatedUniversities: [],
    }),
  );
  assert.equal(noGuideHtml.includes('href="#v6-submission-guide"'), false);
  assert.equal(noGuideHtml.includes('id="v6-submission-guide"'), false);
});

test("Historical V6 adapters (PolicyV6LocalPage and PolicyV6BundlePageLegacy) match intro link to actual guide rendering", async () => {
  const harvardData = await getPolicyV6Data("en", "harvard-university");
  const harvardEvidence = publishedV6Evidence("harvard-university");
  assert.ok(harvardEvidence);
  const harvardUniversity = {
    slug: "harvard-university",
    name: "Harvard University",
    region: "Cambridge",
    country: "United States",
  };
  const harvardWithGuide = renderPageWithoutAsyncChanges(
    PolicyV6LocalPage({
      university: harvardUniversity,
      data: harvardData,
      evidence: harvardEvidence,
      locale: "en",
    }),
  );
  assert.equal(harvardWithGuide.includes('href="#v6-submission-guide"'), true);
  assert.equal(harvardWithGuide.includes('id="v6-submission-guide"'), true);

  const harvardWithoutGuide = renderPageWithoutAsyncChanges(
    PolicyV6LocalPage({
      university: harvardUniversity,
      data: { ...harvardData, studentActionsPilot: undefined, studentActions: undefined },
      evidence: harvardEvidence,
      locale: "en",
    }),
  );
  assert.equal(harvardWithoutGuide.includes('href="#v6-submission-guide"'), false);
  assert.equal(harvardWithoutGuide.includes('id="v6-submission-guide"'), false);

  const ethData = await getPolicyV6Data("en", "eth-zurich");
  const ethView = publishedV6Bundle("eth-zurich", "en");
  assert.ok(ethView);
  const ethUniversity = {
    slug: "eth-zurich",
    name: "ETH Zurich",
    region: "Zurich",
    country: "Switzerland",
  };
  const ethWithGuide = renderPageWithoutAsyncChanges(
    PolicyV6BundlePageLegacy({
      university: ethUniversity,
      data: ethData,
      view: ethView,
      locale: "en",
      relatedUniversities: [],
    }),
  );
  assert.equal(ethWithGuide.includes('href="#v6-submission-guide"'), true);
  assert.equal(ethWithGuide.includes('id="v6-submission-guide"'), true);

  const ethWithoutGuide = renderPageWithoutAsyncChanges(
    PolicyV6BundlePageLegacy({
      university: ethUniversity,
      data: { ...ethData, studentActionsPilot: undefined, studentActions: undefined },
      view: ethView,
      locale: "en",
      relatedUniversities: [],
    }),
  );
  assert.equal(ethWithoutGuide.includes('href="#v6-submission-guide"'), false);
  assert.equal(ethWithoutGuide.includes('id="v6-submission-guide"'), false);
});

test("navigation omits the submission link when the page has no submission guide", async () => {
  const { PolicyReferenceNavigation } = await import("../apps/web/components/policy-reference-layout");
  const without = renderToStaticMarkup(<PolicyReferenceNavigation uiLab submissionGuide={false} />);
  assert.doesNotMatch(without, /href="#submission-checklist"/);
  assert.match(without, /href="#student-faq"/);
  const withGuide = renderToStaticMarkup(<PolicyReferenceNavigation uiLab />);
  assert.match(withGuide, /href="#submission-checklist"/);
});
