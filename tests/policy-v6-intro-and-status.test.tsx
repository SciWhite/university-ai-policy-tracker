import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import React, { Children, cloneElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PolicyV6Provider,
  PolicyV6Intro,
  PolicyV6BeforeTools,
  PolicyV6Faq,
} from "../apps/web/components/policy-v6";
import { PolicyReferenceNavigation } from "../apps/web/components/policy-reference-layout";
import { PolicyV6CompactGuide } from "../apps/web/components/policy-v6-compact-guide";
import { PolicyV6PublicClaimGuide } from "../apps/web/components/policy-v6-public-claim-guide";
import { UniversityAiTools } from "../apps/web/components/university-ai-tools";
import { v6Sections } from "../apps/web/lib/policy-v6-visibility";
import { PolicyV6Changes } from "../apps/web/components/policy-v6-changes";
import { PolicyV6RecordTopics } from "../apps/web/components/policy-v6-record-topics";
import { PolicyV6BundlePage } from "../apps/web/components/policy-v6-bundle-page";
import { PolicyV6BundlePageLegacy } from "../apps/web/components/policy-v6-bundle-page-legacy";
import { PolicyV6LocalPage } from "../apps/web/components/policy-v6-local-page";
import { policyV6StatusTone } from "../apps/web/lib/policy-v6-status";
import { getPolicyV6Data, type LabTopic, type PolicyV6Data } from "../apps/web/lib/policy-v6";
import { policyV6Copy } from "../apps/web/lib/policy-v6-copy";
import { clientSchool, comparisonEmptyMessage, comparisonTopics, policyV6ClientData } from "../apps/web/lib/policy-v6-client-data";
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
    claims: [{ id: key, text: "Example rule", evidence: [{
      quote: "Example quotation", url: "https://example.edu/rules", title: "Rules", language: "en",
    }] }],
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

  // Missing shortcut topics have no placeholder or link.
  const partialData = syntheticV6Data([
    syntheticTopic("coursework", "conditionally_allowed", "Conditional"),
  ]);
  const partialHtml = renderToStaticMarkup(
    <PolicyV6Provider data={policyV6ClientData(partialData)} readingLayout>
      <PolicyV6Intro />
    </PolicyV6Provider>,
  );
  assert.doesNotMatch(partialHtml, /href="#snapshot-privacy_data"/);
  assert.match(partialHtml, /href="#snapshot-coursework"/);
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
  const slug = "lund-university";
  const view = publishedV6Bundle(slug, "en");
  const data = await getPolicyV6Data("en", slug);
  assert.ok(view && view.studentActions && view.publicReferenceGuide);
  const university = {
    slug,
    name: view.school.name,
    region: "Lund",
    country: "Sweden",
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

test("Only cited topics are linked, including unclear statuses and additional-only schools", () => {
  const blank = syntheticTopic("coursework", "allowed", "Allowed");
  blank.claims[0].evidence[0].quote = " ";
  const empty = { ...syntheticTopic("privacy_data", "unclear", "Unclear"), claims: [] };
  const data = syntheticV6Data([blank]);
  const school = data.schools[0];
  school.additionalTopics = [empty];
  const render = () => renderToStaticMarkup(
    <PolicyV6Provider data={policyV6ClientData(data)}>
      <PolicyReferenceNavigation uiLab sections={v6Sections(data, 0)} />
      <PolicyV6Intro />
      <PolicyV6RecordTopics data={data} />
      <PolicyV6Faq hasClaims={false} />
    </PolicyV6Provider>,
  );
  assert.doesNotMatch(render(), /snapshot-|v6-questions|v6-additional-topics|#claims|data-evidence-gap/);
  school.additionalTopics.push(syntheticTopic("disclosure", "unclear", "Unclear"));
  const html = render();
  assert.match(html, /id="v6-additional-topics"/);
  assert.match(html, /href="#snapshot-evidence-disclosure"/);
  assert.equal(html.match(/href="#snapshot-disclosure"/g)?.length, 2);
  assert.doesNotMatch(html, /snapshot-(evidence-)?(privacy_data|coursework)|id="student-policy-heading"/);
  assert.equal(school.additionalTopics.length, 2);
});

test("Empty guides and tool sections disappear while cited procedures retain their original labels", async () => {
  const slug = "universite-paris-saclay";
  const data = await getPolicyV6Data("en", slug);
  const view = publishedV6Bundle(slug, "en")!;
  const university = { slug, name: view.school.name, region: "Paris-Saclay", country: "France" };
  const html = renderPageWithoutAsyncChanges(PolicyV6BundlePage({university, data, view, locale: "en", relatedUniversities: []}));
  assert.doesNotMatch(html, /id="v6-questions"|#university-ai-tools|id="university-ai-tools"|data-evidence-gap/);
  assert.match(html, /snapshot-teaching_guidance/);
  assert.match(html, /href="#v6-submission-guide"/);
  assert.match(html, /href="#record-changes"/);
  assert.match(html, /class="v6-compact-university-search"/);
  const publicGuide = (submissionPermissionGap: boolean) => renderToStaticMarkup(
    <PolicyV6PublicClaimGuide view={{ ...view, publicReferenceGuide: {
      topics: {}, submissionClaimIds: [], submissionPermissionGap,
    } }} locale="en" />,
  );
  assert.equal(publicGuide(false), "");
  assert.match(publicGuide(true), /data-permission-warning="assessment_permission"/);
  assert.equal(renderToStaticMarkup(<UniversityAiTools uiLab records={[]} locale="en" />), "");

  const guide = structuredClone(data.studentActions!);
  guide.procedures = { investigation: [], outcomes: [], appeal: [] };
  const render = () => renderToStaticMarkup(<PolicyV6CompactGuide guide={guide} locale="en" />);
  assert.doesNotMatch(render(), /v6-ai-concerns|<dialog/);
  guide.scope.en = "Applies only to this course.";
  assert.match(render(), /Applies only to this course/);
  guide.scope.en = "Not available";
  assert.doesNotMatch(render(), />Not available</);
  const id = Object.keys(guide.claims).find(key => guide.claims[key].evidence.length)!;
  guide.procedures.appeal = [id];
  assert.match(render(), /data-procedure-group="appeal"><h3>Review &amp; appeal/);
  assert.doesNotMatch(render(), /data-procedure-group="(investigation|outcomes)"|data-evidence-gap/);
  guide.claims[id].evidence = [];
  assert.doesNotMatch(render(), /v6-ai-concerns|<dialog/);
});

test("General-rules notice is shown once per marked page and expires on a source change", async () => {
  const slug = "lund-university";
  for (const locale of ["zh", "en"] as const) {
    const data = await getPolicyV6Data(locale, slug);
    const original = publishedV6Bundle(slug, locale)!;
    const page = (hash?: string) => renderPageWithoutAsyncChanges(PolicyV6BundlePage({
      university: { slug, name: original.school.name, region: "Lund", country: "Sweden" },
      data, locale, relatedUniversities: [],
      view: { ...original, policyScope: hash ? {kind:"no_public_ai_policy_found", sourceBundleSha256:hash} : undefined },
    }));
    const notice = locale === "zh" ? "我们没有找到这所学校公开的 AI 政策" : "We did not find a publicly available AI policy";
    const marked = page(original.sourceBundleSha256);
    assert.equal(marked.split(notice).length, 2);
    assert.doesNotMatch(marked, /作业里可以用 AI 吗|Can I use AI in coursework/);
    assert.equal(page().includes(notice), false);
    assert.equal(page("0".repeat(64)).includes(notice), false);
  }
});

test("Neutral labels replace AI questions when showing general rules", () => {
  for (const locale of ["zh", "en"] as const) {
    const topic = syntheticTopic("coursework", "restricted", "Restricted");
    topic.title = locale === "zh" ? "课程规则" : "Course rules";
    const data = syntheticV6Data([topic], {locale});
    const html = renderToStaticMarkup(<PolicyV6Provider data={{...policyV6ClientData(data), generalRules:true}}>
      <PolicyV6Intro /><PolicyV6Faq />
    </PolicyV6Provider>);
    assert.match(html, new RegExp("<summary>" + topic.title + "</summary>"));
    assert.match(html, new RegExp("<strong>" + topic.title + "</strong>"));
    assert.doesNotMatch(html, /可以用 AI|Can I use AI/);
  }
});

test("A zero count hides only current claims, including the FAQ link, and keeps the historical records", async () => {
  const slug = "lund-university";
  const data = await getPolicyV6Data("en", slug);
  const published = publishedV6Bundle(slug, "en")!;
  const claimDispositions = published.claims.map(claim => ({
    claimId: claim.id, claimSha256: "a".repeat(64), mode: "historical_only" as const,
    scope: "Historical record", reason: "Prior version", historyHref: "/changes/" + slug,
  }));
  const html = renderPageWithoutAsyncChanges(PolicyV6BundlePage({
    university: { slug, name: published.school.name, region: "Lund", country: "Sweden" },
    data, view: { ...published, claimDispositions }, locale: "en", relatedUniversities: [],
  }));
  assert.doesNotMatch(html, /id="claims"|href="#claims"/);
  assert.match(html, /id="v6-excluded-public-records"/);
  assert.ok(claimDispositions.length);
  for (const {claimId} of claimDispositions) assert.ok(html.includes(`data-public-claim-id="${claimId}"`));
});

test("Legacy scoped tools use the Chinese scope note in Chinese reading mode", async () => {
  const slug = "eth-zurich";
  const data = await getPolicyV6Data("zh", slug);
  const view = publishedV6Bundle(slug, "zh")!;
  const html = renderPageWithoutAsyncChanges(PolicyV6BundlePageLegacy({
    university: { slug, name: view.school.name, region: "Zurich", country: "Switzerland" },
    data, view, locale: "zh", relatedUniversities: [],
  }));
  assert.match(html, /以下工具限特定对象、模式或用途/);
  assert.doesNotMatch(html, /These tools have audience/);
});

test("Comparison and CSV include an evidenced exam row missing from the current school", () => {
  const coursework = syntheticTopic("coursework", "allowed", "Allowed");
  const exams = syntheticTopic("exams", "restricted", "Restricted");
  const current = syntheticV6Data([coursework, { ...exams, claims: [] }]);
  const other = syntheticV6Data([coursework]).schools[0];
  other.slug = "other";
  other.additionalTopics = [exams, { ...coursework, key: "unsupported", claims: [] }];
  const schools = [policyV6ClientData(current).schools[0], clientSchool(other)];
  assert.deepEqual(comparisonTopics(schools, false).map(t => t.key), ["coursework", "exams"]);
  assert.deepEqual(comparisonTopics(schools, true).map(t => t.key), ["exams"]);
  assert.equal(schools[0].topics.some(t => t.key === "exams"), false);
  assert.equal(schools[1].additionalTopics[0].status, "restricted");
});

test("Comparison works even when the current school has no cited topics", () => {
  const exam = syntheticTopic("exams", "required", "Required");
  const current = syntheticV6Data([{ ...exam, claims: [] }]);
  const other = { ...syntheticV6Data([exam]).schools[0], slug: "other" };
  const schools = [policyV6ClientData(current).schools[0], clientSchool(other)];
  for (const differences of [false, true]) {
    assert.deepEqual(comparisonTopics(schools, differences).map(t => t.key), ["exams"]);
    assert.deepEqual(comparisonTopics(schools.slice(0, 1), differences), []);
  }
});

test("No cited topics and identical cited statuses have different comparison messages", () => {
  const exam = syntheticTopic("exams", "restricted", "Restricted");
  const empty = clientSchool(syntheticV6Data([{...exam, claims: []}]).schools[0]);
  const pair = [empty, {...empty, slug: "other"}];
  for (const differences of [false, true]) assert.deepEqual(comparisonTopics(pair, differences), []);
  assert.equal(comparisonEmptyMessage(pair, policyV6Copy("zh")), "没有可对比的主题。");
  assert.equal(comparisonEmptyMessage(pair, policyV6Copy("en")), "No topics to compare.");
  assert.equal(comparisonEmptyMessage(pair, policyV6Copy("fr")), "No topics to compare.");
  const cited = clientSchool(syntheticV6Data([exam]).schools[0]);
  const same = [cited, {...cited, slug: "other"}];
  assert.deepEqual(comparisonTopics(same, true), []);
  assert.equal(comparisonEmptyMessage(same, policyV6Copy("zh")), policyV6Copy("zh").same);
});
