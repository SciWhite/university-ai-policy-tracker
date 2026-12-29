import { readJsonLines } from "../scripts/content-release/large-json";
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { applyClaims, applyReextractedEvidence, applyTools, buildCandidate, checkDecisions, jsha, onlyDecodedEmails, relocateRecordSources, resolvePreviousRevision, resolvePublishedAt, updateSchoolTopics, updateView, type CorrectionDecisions, type PageContext } from "../scripts/content-release/correction-apply";
import { isGenericCountSummary, lintCorrection, placeholderScope, resolveLint, unsupportedSentences, zhFactGaps } from "../scripts/content-release/correction-lint";
import { checkReview, finalizeCorrection, MergedTree, prepareCorrection } from "../scripts/content-release/correct";
import { checkRecordRevisions, cloudflareEmailPlaceholders, staleCatalogRecords, staleLocaleIndexEntries } from "../scripts/content-release/validate";
import { resetContentRuntimeForTests } from "../apps/web/lib/content-runtime";

const repoRoot = process.cwd();

test("guide scope restoration binds the exact legacy row and evidence group without changing records or siblings", () => {
  const slug = "example", id = "coursework:presentation-a", before = "University guidance and departmental rules.";
  const row = { id, scope: before, basisRef: { topicKey: "coursework", groupId: "presentation-a" }, basisObjectType: "presentation_evidence" };
  const group = { id: row.basisRef.groupId, evidence: [{ quote: "Exact quotation." }] };
  const school = { slug, revision: "v6-parent", topics: [{ key: "coursework", evidenceScope: before, claims: [group, { id: "other" }] }], additionalTopics: [] };
  const view = { school, studentActions: { claims: { [id]: row, other: { scope: before } } }, publication: { releaseId: school.revision }, editorialProjection: { acceptance: {} } };
  const locale = { schools: [school], views: { [slug]: view } };
  const record = { entity: { slug }, claims: [{ id: "canonical" }], lastChangedAt: "2026-01-02" };
  const parent = { revision: school.revision, records: { summaries: [record], changesBySlug: {}, recordRevisions: {
    [slug]: { universityRevisionId: school.revision, recordSha256: jsha(record) }
  } }, pages: { slugs: [slug], locales: { en: locale, zh: structuredClone(locale) } }, history: {} };
  const scope = { before, en: "Law School coursework only.", zh: "仅限法学院课程作业。" };
  const change = decisions({ captures: {}, schools: { [slug]: { claims: [], presentation: { guideRowScopes: { [id]: scope } } } } });
  const build = () => buildCandidate(parent, change, { publishedAt: "2026-12-29", projections: {}, summaryAt: () => record });
  assert.deepEqual(checkDecisions(change), []);
  const candidate = build();
  assert.deepEqual(candidate.records.summaries, [record]);
  assert.deepEqual(candidate.touched[slug], []);
  for (const key of ["en", "zh"]) {
    const next = candidate.pages.locales[key], v = next.views[slug];
    assert.deepEqual(next.schools[0], v.school);
    assert.deepEqual(v.studentActions.claims[id], { ...row, scope: scope.en, scopeZh: scope.zh });
    assert.deepEqual(v.school.topics[0].claims, [{ ...group, scope: scope.en, scopeZh: scope.zh }, { id: "other" }]);
    assert.equal(v.studentActions.claims.other.scope, before);
    assert.equal(v.editorialProjection.acceptance, undefined);
  }
  assert.equal(row.scope, before);
  scope.zh = "English only";
  assert.ok(checkDecisions(change).length);
  scope.zh = "法学院课程作业";
  change.schools[slug].presentation!.topicScopes = {};
  assert.ok(checkDecisions(change).length);
  delete change.schools[slug].presentation!.topicScopes;
  scope.before = "Stale scope";
  assert.throws(build, /legacy guide row/);
  scope.before = before;
  row.basisRef.groupId = "missing";
  assert.throws(build, /legacy guide row/);
});
const HASH = "bbac849b9594a8b457ebd0c8224ec47bebaf0c91521ec2c599bf202c7faeff14";
const URL_ = "https://poorvucenter.yale.edu/teaching/teaching-resource-library/ai-guidance-for-teachers/ai-course-assignment-design/academic";

/** A local-only test correction of one published V6 school (never published). */
function decisions(overrides: Partial<CorrectionDecisions> = {}): CorrectionDecisions {
  return {
    schemaVersion: "uapt-content-correction-v1", revision: "v6-test-correction-yale", author: "author-run",
    changeSummary: { en: "Test correction of one Yale claim (local test only).", zh: "测试更正一项耶鲁声明（仅本地测试）。" },
    approval: { publication: "LOCAL TEST ONLY - never published" },
    captures: { poorvu: { sourceUrl: URL_, snapshotHash: HASH, retrievedAt: "2026-11-01T10:00:00.000Z", citationTitle: "Academic Integrity and Detection", publisher: "Yale University", sourceType: "official_guidance", verification: "test binding" } },
    schools: { "yale-university": { claims: [
      { action: "correct", id: "yale-claim-7", claimType: "academic_integrity", confidence: 0.97, claimValue: "ai_text_without_attribution_violation",
        claimText: "Yale's Poorvu Center guidance says that inserting AI-generated text into an assignment without proper attribution violates academic integrity.",
        evidence: [{ sourceUrl: URL_, snapshotHash: HASH, quote: "Inserting AI-generated text into an assignment without proper attribution is a violation of academic integrity", location: "Academic Integrity and Detection" }] },
      { action: "add", id: "yale-claim-test-unauthorized-use", claimType: "academic_integrity", confidence: 0.9, claimValue: "unauthorized_ai_use", insertAfter: "yale-claim-7", topics: ["disclosure"],
        claimText: "Yale's Poorvu Center guidance adds that using AI tools in a way the instructor did not authorize may also be an academic integrity violation.",
        evidence: [{ capture: "poorvu", quote: "using AI tools in a manner that was not authorized by your instructor may also be co", location: "Academic Integrity and Detection" }] }
    ] } },
    ...overrides
  };
}

test("decisions are checked before anything is built", () => {
  assert.deepEqual(checkDecisions(decisions()), []);
  const bad = decisions({ captures: {} });
  assert.ok(checkDecisions(bad).some(p => /no capture declared/.test(p)));
  const noApproval = { ...decisions(), approval: { publication: "" } };
  assert.ok(checkDecisions(noApproval).some(p => /approval.publication/.test(p)));
  const noEvidence = decisions(); noEvidence.schools["yale-university"].claims[0].evidence = [];
  assert.ok(checkDecisions(noEvidence).some(p => /evidence quotes are required/.test(p)));
  const badOverride = decisions(); badOverride.schools["yale-university"].presentation = { statusOverrides: { disclosure: { status: "", en: "Depends", zh: "" } } };
  assert.ok(checkDecisions(badOverride).some(p => /statusOverrides\/disclosure/.test(p)));
  badOverride.schools["yale-university"].presentation = { statusOverrides: { disclosure: { status: "approval_needed", en: "Depends", zh: "视情况而定" } } };
  assert.ok(checkDecisions(badOverride).some(p => /statusOverrides\/disclosure: unsupported V6 status/.test(p)));
  const unpinnedSnapshot = decisions();
  unpinnedSnapshot.schools["yale-university"].invalidateSnapshotBasis = "latest";
  assert.ok(checkDecisions(unpinnedSnapshot).some(p => /previous basis fingerprint/.test(p)));
});

test("an exact official mirror changes live citation links while preserving quotes and retrieval dates", () => {
  const slug = "yale-university";
  const oldUrl = "https://archive.yale.edu/old-policy.pdf";
  const dates = { retrievedAt: "2026-09-10T13:02:00.000Z" };
  const source = { id: "official-original", sourceUrl: oldUrl, finalUrl: oldUrl, snapshotHash: HASH, official: true, ...dates };
  const evidence = { sourceUrl: oldUrl, sourceSnapshotHash: HASH, evidenceSnippet: "Original quotation.", attribution: source, ...dates };
  const claim = { id: "existing", claimText: "Original substantive rule.", evidence: [evidence], lastCheckedAt: dates.retrievedAt };
  const input = decisions({ schools: { [slug]: { claims: [], relocateSources: [{ sourceId: source.id, sourceUrl: oldUrl, capture: "poorvu" }] } } });
  input.captures.poorvu.textSha256 = "a".repeat(64);
  assert.deepEqual(checkDecisions(input), []);

  const parent = { officialSources: [source], claims: [claim], lastCheckedAt: dates.retrievedAt };
  const next = structuredClone(parent);
  const relocation = relocateRecordSources(input, slug, next);
  assert.deepEqual([...relocation.claimIds], [claim.id]);
  const moved = { ...source, sourceUrl: URL_, finalUrl: URL_ };
  assert.deepEqual(next, { ...parent, officialSources: [moved], claims: [{ ...claim, evidence: [{ ...evidence, sourceUrl: URL_, attribution: moved }] }] });
  assert.equal(parent.officialSources[0].sourceUrl, oldUrl);

  const references = [{ url: oldUrl, hash: HASH }, { url: oldUrl, hash: "b".repeat(64) }];
  const projected = references.map(row => ({ ...row, quote: "Original quotation." }));
  const school = { topics: [{ key: "research_publication", sources: structuredClone(references), claims: [{ id: claim.id, text: "Curated wording.", evidence: projected }] }], additionalTopics: [] };
  const ctx: PageContext = { slug, revision: input.revision, summary: next, tools: [], added: [], changed: new Set(), ps: {}, renamed: {}, sourceRelocations: relocation.urls };
  updateSchoolTopics(ctx, school, "en");
  assert.deepEqual(school.topics[0].sources, [{ ...references[0], url: URL_ }, references[1]]);
  assert.equal(school.topics[0].claims[0].text, "Curated wording.");
  assert.equal(school.topics[0].claims[0].evidence[0].url, URL_);
  assert.equal(school.topics[0].claims[0].evidence[1].url, oldUrl);

  input.captures.poorvu.snapshotHash = "c".repeat(64);
  assert.throws(() => relocateRecordSources(input, slug, structuredClone(parent)), /unique official source version/);
});

test("a superseded official source requires successor citations for every previous claim", () => {
  const slug = "yale-university";
  const sourceUrl = "https://archive.yale.edu/prior-policy.pdf";
  const snapshotHash = "b".repeat(64);
  const source = { id: "prior", sourceUrl, snapshotHash, official: true };
  const existing = { id: "yale-claim-7", evidence: [{ sourceUrl, sourceSnapshotHash: snapshotHash, attribution: source }] };
  const parent = { entity: {}, summary: "1 official source attributions", claims: [existing], officialSources: [source] };
  const input = decisions();
  input.captures.poorvu.textSha256 = "c".repeat(64);
  input.schools[slug].retireSupersededSources = [{ id: source.id, sourceUrl, snapshotHash, replacementCaptures: ["poorvu"] }];
  assert.deepEqual(checkDecisions(input), []);
  const accepted = structuredClone(parent);
  applyClaims(input, slug, accepted, "2026-11-02T00:00:00.000Z");
  assert.deepEqual(accepted.officialSources.map(row => row.sourceUrl), [URL_]);
  assert.equal(accepted.claims[0].id, existing.id);
  assert.equal(parent.officialSources[0].sourceUrl, sourceUrl);

  const earlier = structuredClone(parent);
  earlier.claims.push({ ...existing, id: "still-cites-old-source" });
  assert.throws(() => applyClaims(input, slug, earlier, "2026-11-02T00:00:00.000Z"), /still supports an active claim/);
  input.schools[slug].claims = [];
  assert.throws(() => applyClaims(input, slug, structuredClone(parent), "2026-11-02T00:00:00.000Z"), /not cited by an active claim/);
});

test("source corrections retire unreferenced tracker attributions by exact identity", () => {
  const tracker = { id: "tracker-history", sourceUrl: "https://eduaipolicy.org/changes/yale-university", snapshotHash: HASH };
  const official = { id: "university-policy", sourceUrl: URL_, snapshotHash: HASH };
  const claim = { id: "existing", evidence: [{ sourceUrl: URL_, attribution: official }] };
  const summary = { entity: {}, claims: [claim], summary: "2 official source attributions", officialSources: [official, tracker] };
  const input = decisions({ schools: { "yale-university": { claims: [], removeTrackerSourceAttributions: [tracker] } } });
  assert.deepEqual(checkDecisions(input), []);
  const next = structuredClone(summary);
  applyClaims(input, "yale-university", next, "2026-11-02T00:00:00.000Z");
  assert.deepEqual(next.officialSources, [official]);
  assert.deepEqual(next.claims, summary.claims);
  assert.equal(next.summary, "1 official source attributions");
  assert.equal(summary.officialSources.length, 2);
  const sourceInUse = { ...summary, claims: [{ id: "existing", evidence: [{ sourceUrl: tracker.sourceUrl, attribution: tracker }] }] };
  assert.throws(() => applyClaims(input, "yale-university", sourceInUse, "2026-11-02T00:00:00.000Z"), /still supports a claim/);
  input.schools["yale-university"].removeTrackerSourceAttributions = [{ ...tracker, snapshotHash: "a".repeat(64) }];
  assert.throws(() => applyClaims(input, "yale-university", summary, "2026-11-02T00:00:00.000Z"), /does not match the selected record/);
  input.schools["yale-university"].removeTrackerSourceAttributions = [official];
  assert.ok(checkDecisions(input).some(problem => problem.includes("tracker URLs")));
});

test("a duplicate tool can be removed when its retained equivalent has current evidence", () => {
  const input = decisions();
  const slug = "yale-university";
  input.schools[slug].retireToolDuplicates = [{ duplicate: "M365 Copilot", retain: "Microsoft 365 Copilot" }];
  assert.ok(checkDecisions(input).some(problem => problem.includes("duplicate tool retirement")));
  input.schools[slug].tools = [{
    match: "Microsoft 365 Copilot",
    set: { rawToolName: "M365 Copilot (Premium)" },
    replaceEvidence: [{ capture: "poorvu", quote: "Faculty and staff can request a licence.", location: "Access" }],
  }];
  assert.equal(checkDecisions(input).length, 0);
  const duplicate = { rawToolName: "M365 Copilot", tool: "microsoft_copilot_for_m365" };
  const retained = { rawToolName: "Microsoft 365 Copilot", tool: "microsoft_copilot_for_m365" };
  assert.throws(() => applyTools(input, slug, [duplicate, { ...retained, tool: "microsoft_copilot" }]), /must share a canonical tool/);
  const tools = [structuredClone(duplicate), structuredClone(retained)];
  const renamed = applyTools(input, slug, tools);
  assert.deepEqual(tools.map(tool => tool.rawToolName), ["M365 Copilot (Premium)"]);
  const view = { tools: [duplicate, retained], scopedToolNames: [duplicate.rawToolName, retained.rawToolName] };
  const ctx: PageContext = {
    slug, revision: input.revision, summary: { claims: [], officialSources: [] },
    tools, changed: new Set(), added: [], renamed, ps: {}, toolsTouched: true,
    touchedTools: new Set(["M365 Copilot (Premium)"]),
    retiredTools: new Map([["M365 Copilot", "M365 Copilot (Premium)"]]),
  };
  updateView(ctx, view, { fingerprint: "next" }, "parent");
  assert.deepEqual(view.tools.map(tool => tool.rawToolName), ["M365 Copilot (Premium)"]);
  assert.deepEqual(view.scopedToolNames, ["M365 Copilot (Premium)"]);
});

test("an addition uses the declared source, keeps other tool cards, and rejects duplicate names", () => {
  const input = decisions();
  const slug = "yale-university";
  const record = {
    rawToolName: "University AI Chat", tool: "institutional_ai_service" as const,
    availability: "allowed" as const, endorsementType: "officially_endorsed" as const,
  };
  const evidence = { capture: "poorvu", quote: "Students can use University AI Chat.", location: "Student access" };
  input.schools[slug].addTools = [{ record, evidence: [] }];
  assert.ok(checkDecisions(input).some(problem => /new tool.*evidence quotes are required/.test(problem)));
  input.schools[slug].addTools[0].evidence = [evidence];
  assert.deepEqual(checkDecisions(input), []);
  const retained = { rawToolName: "Existing tool", tool: "microsoft_copilot" };
  const tools = [retained];
  const renamed = applyTools(input, slug, tools, "Yale University");
  assert.deepEqual(tools[1], {
    ...record, universityName: "Yale University", universitySlug: slug, reviewState: "agent_reviewed",
    evidence: [{ sourceUrl: URL_, evidenceSnippet: evidence.quote, snapshotHash: HASH, reviewState: "agent_reviewed" }],
  });
  assert.throws(() => applyTools(input, slug, tools, "Yale University"), /Tool already exists/);
  const ctx: PageContext = {
    slug, revision: input.revision, summary: { claims: [], officialSources: [] },
    tools, changed: new Set(), added: [], renamed, ps: {}, toolsTouched: true,
    addedToolNames: new Set([record.rawToolName]),
  };
  const existingView = { tools: [retained], toolDisplayMode: "historical_discovery" };
  updateView(ctx, existingView, { fingerprint: "next" }, "parent");
  assert.deepEqual(existingView.tools.map(tool => tool.rawToolName), ["Existing tool", "University AI Chat"]);
  assert.equal(existingView.toolDisplayMode, "historical_discovery");
  const emptyView = { tools: [], toolDisplayMode: "historical_discovery" };
  updateView({ ...ctx, tools: [tools[1]] }, emptyView, { fingerprint: "next" }, "parent");
  assert.deepEqual(emptyView.tools, [tools[1]]);
  assert.equal(emptyView.toolDisplayMode, undefined);
});

test("statusOverrides mirrors en/zh into existing view.topicLabels['<topic>:status'] and rejects unknown keys", () => {
  const claim = { id: "c1", claimText: "Claim text.", lastCheckedAt: "2026-11-01T00:00:00.000Z", evidence: [{ sourceUrl: URL_, sourceSnapshotHash: HASH, evidenceSnippet: "Quoted.", snippetLocation: "Section 1", retrievedAt: "2026-11-01T00:00:00.000Z", sourceLanguage: "en", attribution: { citationTitle: "Policy" } }] };
  const summary = { entity: { slug: "test-u" }, claims: [claim], officialSources: [{ id: "src-1" }], lastCheckedAt: "2026-11-01T00:00:00.000Z" };
  const makeSchool = (lang: "en" | "zh") => ({
    slug: "test-u", fingerprint: "old-fp", revision: "v6-old", checkedAt: "2026-10-01T00:00:00.000Z",
    topics: [
      { key: "coursework", title: lang === "zh" ? "课程作业" : "Coursework", status: "permitted", statusLabel: lang === "zh" ? "允许" : "Permitted", summary: "s", scope: "sc", sources: [], claims: [] },
      { key: "disclosure", title: lang === "zh" ? "披露要求" : "Disclosure", status: "unclear", statusLabel: lang === "zh" ? "未明确" : "Unclear", summary: "s", scope: "sc", sources: [], claims: [] }
    ],
    additionalTopics: [
      { key: "academic_integrity", title: lang === "zh" ? "学术诚信" : "Academic integrity", status: "restricted", statusLabel: lang === "zh" ? "受限" : "Restricted", summary: "s", scope: "sc", sources: [], claims: [] }
    ]
  });
  const makeView = () => ({
    publicationApproved: false, sourceBundleSha256: "old-fp", school: {}, claims: [], sources: [], tools: [],
    completenessReview: { schemaVersion: "uapt-v6-completeness-review-v1", contentSha256: "stale" },
    topicLabels: {
      coursework: { en: "Coursework", zh: "课程作业" },
      "coursework:status": { en: "Permitted", zh: "允许" },
      disclosure: { en: "Disclosure", zh: "披露要求" },
      "disclosure:status": { en: "Unclear", zh: "未明确", preserved: true },
      academic_integrity: { en: "Academic integrity", zh: "学术诚信" },
      "academic_integrity:status": { en: "Restricted", zh: "受限" }
    }
  });
  const ctx: PageContext = {
    slug: "test-u", revision: "v6-next", summary, tools: [], changed: new Set(), added: [], renamed: {},
    ps: { statusOverrides: { disclosure: { status: "conditionally_allowed", en: "Depends on course", zh: "视课程而定" }, academic_integrity: { status: "blocked", en: "Prohibited", zh: "禁止" } } }
  };
  for (const lang of ["en", "zh"] as const) {
    const school = makeSchool(lang);
    const view = makeView();
    updateSchoolTopics(ctx, school, lang);
    updateView(ctx, view, school, "old-fp");
    const disc = school.topics.find(t => t.key === "disclosure")!;
    const ai = school.additionalTopics.find(t => t.key === "academic_integrity")!;
    assert.equal(disc.status, "conditionally_allowed");
    assert.equal(disc.statusLabel, lang === "zh" ? "视课程而定" : "Depends on course");
    assert.equal(ai.status, "blocked");
    assert.equal(ai.statusLabel, lang === "zh" ? "禁止" : "Prohibited");
    assert.deepEqual(view.topicLabels["disclosure:status"], { en: "Depends on course", zh: "视课程而定", preserved: true });
    assert.deepEqual(view.topicLabels["academic_integrity:status"], { en: "Prohibited", zh: "禁止" });
    assert.deepEqual(view.topicLabels.disclosure, { en: "Disclosure", zh: "披露要求" });
    assert.deepEqual(view.topicLabels["coursework:status"], { en: "Permitted", zh: "允许" });
    assert.equal(view.publicationApproved, false);
    assert.equal("completenessReview" in view, false);
    assert.deepEqual(view.claims, summary.claims);
  }
  const badCtx: PageContext = { ...ctx, ps: { statusOverrides: { unknown_topic: { status: "conditionally_allowed", en: "Depends", zh: "视情况" } } } };
  assert.throws(() => updateSchoolTopics(badCtx, makeSchool("en"), "en"), /Topic unknown_topic is not on test-u's page/);
  assert.throws(() => updateView(badCtx, makeView(), makeSchool("en"), "old-fp"), /Topic status label unknown_topic:status missing in the test-u view/);
});


test("guide corrections bind replacement copy to current claims and retire only presentation groups", () => {
  const claim = {
    id: "c1", claimText: "Use the declared examination materials.", claimType: "academic_integrity",
    lastCheckedAt: "2026-11-01T00:00:00.000Z", reviewState: "agent_reviewed",
    evidence: [{
      sourceUrl: URL_, sourceSnapshotHash: HASH, evidenceSnippet: "Verified wording.",
      snippetLocation: "Rule 1", sourceLanguage: "en", retrievedAt: "2026-11-01T00:00:00.000Z",
      attribution: { citationTitle: "Policy" }
    }]
  };
  const original = { en: "Follow the earlier rule.", zh: "遵守原有规则。", kind: "requirement" as const, claimIds: ["exams:old"] };
  const action = { en: "Use the declared materials.", zh: "使用已获准的资料。", kind: "requirement" as const, claimIds: [claim.id] };
  const oldUrl = "https://example.edu/old-guidance";
  const school = () => ({
    slug: "test-u", fingerprint: "parent", checkedAt: "2026-11-01T00:00:00.000Z",
    topics: [{ key: "exams", claims: [{ id: "old", text: "Retained old wording.", evidence: [{ quote: "Earlier text.", url: oldUrl, hash: HASH }] }], sources: [{ url: oldUrl, hash: HASH }] }],
    additionalTopics: []
  });
  const view = () => ({
    tools: [], studentActions: { do: [structuredClone(original)], dont: [], procedures: {}, claims: {
      "exams:old": { id: "exams:old", text: "Earlier text.", basisRef: { topicKey: "exams", groupId: "old" } }
    } }
  });
  const ctx: PageContext = {
    slug: "test-u", revision: "v6-next", summary: { claims: [claim], officialSources: [], lastCheckedAt: claim.lastCheckedAt },
    tools: [], changed: new Set(), added: [], renamed: {},
    ps: { studentGuideActions: [{ side: "do", before: original.en, action }], removePresentationGroups: { exams: ["old"] }, addTopicClaims: { exams: [claim.id] } }
  };
  const before = school(), nextSchool = structuredClone(before), nextView = view();
  updateSchoolTopics(ctx, nextSchool, "en");
  updateView(ctx, nextView, nextSchool, "parent");
  assert.deepEqual(nextView.studentActions.do, [action]);
  assert.equal("exams:old" in nextView.studentActions.claims, false);
  assert.equal(view().studentActions.claims["exams:old"].text, "Earlier text.");
  const claims = nextView.studentActions.claims as Record<string, { evidence?: unknown }>;
  assert.deepEqual(claims[claim.id].evidence, [{ quote: "Verified wording.", url: URL_, language: "en", hash: HASH, location: "Rule 1" }]);
  assert.deepEqual(nextSchool.topics[0].claims.map(row => row.id), [claim.id]);
  assert.deepEqual(nextSchool.topics[0].sources, [{ url: URL_, hash: HASH }]);
  assert.equal(before.topics[0].claims[0].evidence[0].quote, "Earlier text.");
  const wrongOriginal: PageContext = { ...ctx, ps: { studentGuideActions: [{ side: "do", before: "Other text.", action }] } };
  assert.throws(() => updateView(wrongOriginal, view(), nextSchool, "parent"), /expected one original guide action/);
  const badReference: PageContext = { ...ctx, ps: { studentGuideActions: [{ side: "do", before: original.en, action: { ...action, claimIds: ["missing"] } }] } };
  assert.throws(() => updateView(badReference, view(), nextSchool, "parent"), /invalid guide evidence claim missing/);
  const historicalView = () => ({
    ...view(),
    claimDispositions: [{ claimId: claim.id, mode: "historical_only", scope: "Earlier examination rules.", reason: "Superseded guidance." }]
  });
  const currentDisposition = { mode: "scoped_reference" as const, scope: "Materials in this examination.", reason: "Current rules checked against the replacement source." };
  const scoped: PageContext = { ...ctx, ps: { ...ctx.ps, dispositions: { [claim.id]: currentDisposition } } };
  assert.throws(() => updateView(scoped, historicalView(), nextSchool, "parent"), /disposition mode change requires a claim correction for c1/);
  const scopedView = historicalView();
  updateView({ ...scoped, changed: new Set([claim.id]) }, scopedView, nextSchool, "parent");
  assert.deepEqual(scopedView.studentActions.do, [action]);
  assert.equal(scopedView.claimDispositions[0].mode, "scoped_reference");
  assert.equal(scopedView.claimDispositions[0].scope, currentDisposition.scope);
  const rejected: PageContext = { ...ctx, ps: { removePresentationGroups: { exams: [claim.id] } } };
  assert.throws(() => updateSchoolTopics(rejected, nextSchool, "en"), /Cannot remove presentation group c1/);
  const linked = { ...nextSchool, additionalTopics: [{ ...structuredClone(nextSchool.topics[0]), key: "coursework" }] };
  const detach: PageContext = { ...ctx, ps: { removeTopicClaims: { exams: [claim.id] } } };
  updateSchoolTopics(detach, linked, "en");
  assert.deepEqual(linked.topics[0].claims, []);
  assert.deepEqual(linked.topics[0].sources, []);
  assert.deepEqual(linked.additionalTopics[0].claims.map(row => row.id), [claim.id]);
  assert.deepEqual(detach.summary.claims, [claim]);
});

test("claim evidence preserves the declared language of the captured quote", () => {
  const input = decisions();
  input.schools["yale-university"].claims = input.schools["yale-university"].claims.slice(1);
  input.schools["yale-university"].claims[0].insertAfter = undefined;
  const summary = { entity: {}, officialSources: [], claims: [] as Array<{ evidence: Array<{ sourceLanguage: string; attribution: { sourceRights: string } }> }>, summary: "Yale" };
  applyClaims(input, "yale-university", summary, "2026-11-02T00:00:00.000Z");
  assert.equal(summary.claims[0].evidence[0].sourceLanguage, "en");
  input.captures.poorvu.sourceLanguage = "fr";
  summary.claims = [];
  applyClaims(input, "yale-university", summary, "2026-11-02T00:00:00.000Z");
  assert.equal(summary.claims[0].evidence[0].sourceLanguage, "fr");
  assert.match(summary.claims[0].evidence[0].attribution.sourceRights, /original rights and terms/);
  input.captures.poorvu.sourceLanguage = "French text";
  assert.ok(checkDecisions(input).some(problem => problem.includes("sourceLanguage must be a language tag")));
});

test("publishedAt defaults to build time and is never in the future or before the parent", () => {
  const now = new Date("2026-11-06T09:00:00.000Z");
  assert.equal(resolvePublishedAt(undefined, now), now.toISOString());
  assert.equal(resolvePublishedAt("2026-11-06T08:00:00Z", now), "2026-11-06T08:00:00.000Z");
  assert.throws(() => resolvePublishedAt("2026-11-06T09:00:01Z", now), /in the future/);
  assert.throws(() => resolvePublishedAt("2026-10-01T00:00:00Z", now, "2026-10-28T00:00:00Z"), /before the parent revision/);
});

test("previousRevisionId must read back the parent record", () => {
  const parent = { entity: { slug: "cmu" }, claims: [] };
  const at = (revision: string) => revision === "v6-parent" ? parent : revision === "v6-other" ? { ...parent, claims: [{ id: "x" }] } : undefined;
  // CMU and Edinburgh pinned a dataset release id; the parent revision holds the identical record.
  assert.equal(resolvePreviousRevision("cmu", ["public-release-20260924-002", "v6-parent"], jsha(parent), at), "v6-parent");
  assert.equal(resolvePreviousRevision("cmu", ["v6-parent"], jsha(parent), at), "v6-parent");
  assert.throws(() => resolvePreviousRevision("cmu", ["v6-other", "public-release-x"], jsha(parent), at), /no readable V6 revision/);
});

test("lint: generic count summaries, zh fact gaps, placeholders and unsupported sentences", () => {
  const uq = "The University of Queensland: 16 current source-backed claims and 10 official source attributions, with course, assessment, research, data and institutional-tool scopes distinguished. The institution audit remains PARTIAL; held decisions, remaining coverage gaps and source representation limits are retained. No public student snapshot is approved by this update.";
  assert.equal(isGenericCountSummary(uq, "The University of Queensland"), true);
  assert.equal(isGenericCountSummary("Stanford's BCA guidance adopted on October 15, 2026 sets a default course AI policy: practice and surface-level editing are allowed without disclosure; deliverables are not.", "Stanford University"), false);
  assert.deepEqual(zhFactGaps("ChatGPT Edu Plus is available to students from 1 March 2027.", "学生自 2027 年 3 月 1 日起可使用 ChatGPT Edu Plus。"), []);
  const gaps = zhFactGaps("ChatGPT Edu Plus is available to students from 1 March 2027 under the UQ licence, with data kept in Australia and no training on prompts.", "学生可以使用。");
  assert.ok(gaps.some(g => /numbers missing/.test(g)) && gaps.some(g => /names missing/.test(g)) && gaps.some(g => /much shorter/.test(g)));
  assert.match(placeholderScope("TBD", "en") ?? "", /placeholder/);
  assert.match(placeholderScope("Applies to coursework in all faculties.", "zh", "Applies to coursework in all faculties.") ?? "", /no Chinese text|en text/);
  assert.equal(placeholderScope("适用于所有学院的课程作业，以课程说明为准。", "zh", "Applies to coursework in all faculties."), undefined);
  const evidence = "Assessment tasks are classified as secure or open from Semester 2, 2026. Secure assessment counts for at least 50% of the course.";
  assert.deepEqual(unsupportedSentences("UQ classifies tasks as secure or open from Semester 2, 2026.", evidence, ["UQ"]), []);
  assert.equal(unsupportedSentences("UQ classifies tasks as secure or open from Semester 2, 2026.", evidence).length, 1);
  assert.equal(unsupportedSentences("Secure assessment counts for at least 60% of the course.", evidence).length, 1);
});

test("lint: no claim left in no topic, checked dates follow evidence, acknowledgements only for review findings", () => {
  const claim = (id: string, checked: string, retrieved: string) => ({ id, claimText: `Claim ${id}`, lastCheckedAt: checked, evidence: [{ retrievedAt: retrieved, evidenceSnippet: "q" }] });
  const school = (ids: string[]) => ({ slug: "s", checkedAt: "2026-11-01T00:00:00Z", topics: [{ key: "coursework", title: "Coursework", claims: ids.map(id => ({ id, text: `Claim ${id}`, evidence: [] })) }], additionalTopics: [] });
  const pages = (ids: string[]) => ({ locales: { en: { schools: [school(ids)], views: {}, entities: {} } } });
  const records = (claims: unknown[]) => ({ summaries: [{ entity: { slug: "s", name: "S" }, summary: "", claims, lastCheckedAt: "2026-11-01T00:00:00Z" }] });
  const findings = lintCorrection({
    slugs: ["s"], touched: { s: ["a", "new"] }, presentation: { s: {} },
    parent: { records: records([claim("a", "2026-10-01T00:00:00Z", "2026-10-01T00:00:00Z"), claim("b", "2026-10-01T00:00:00Z", "2026-10-01T00:00:00Z")]), pages: pages(["a", "b"]) },
    next: { records: records([claim("a", "2026-10-01T00:00:00Z", "2026-11-02T00:00:00Z"), claim("b", "2026-10-01T00:00:00Z", "2026-10-01T00:00:00Z"), claim("new", "2026-11-01T00:00:00Z", "2026-11-01T00:00:00Z")]), pages: pages(["a"]) }
  });
  const codes = findings.map(f => `${f.code}:${f.target}`);
  assert.ok(codes.includes("claim-without-topic:claims/new"), "an added claim needs a topic");
  assert.ok(codes.includes("claim-without-topic:claims/b"), "a claim that had a topic keeps one");
  assert.ok(codes.includes("checked-at-before-evidence:claims/a"));
  assert.ok(codes.includes("checked-at-before-evidence:record/lastCheckedAt"));
  const review = { code: "zh-missing-facts", severity: "review" as const, slug: "s", target: "topicSummaries/exams", message: "numbers missing in zh: 50" };
  const resolved = resolveLint([...findings, review], [
    { code: "zh-missing-facts", slug: "s", target: "topicSummaries/exams", reason: "zh states the half as 一半; reviewed" },
    { code: "claim-without-topic", slug: "s", target: "claims/new", reason: "hard findings cannot be waived" }
  ]);
  assert.equal(resolved.acknowledged.length, 1);
  assert.ok(resolved.blocking.some(f => f.target === "claims/new"));
});

test("the review binds the exact candidate and is not the author's", () => {
  const report = { revision: "v6-x", author: "author-run", preparedAt: "2026-11-06T08:00:00.000Z", candidateSha256: { records: "1", pages: "2", history: "3" } };
  const review = { schemaVersion: "uapt-content-correction-review-v1", revision: "v6-x", candidateSha256: { records: "1", pages: "2", history: "3" }, decision: "accepted", reviewer: "reviewer-run", reviewedAt: "2026-11-06T08:30:00.000Z", scope: "presentation_only" };
  const now = new Date("2026-11-06T09:00:00.000Z");
  assert.deepEqual(checkReview(review, report, now), []);
  assert.ok(checkReview({ ...review, reviewer: "author-run" }, report, now).some(p => /must not be the author/.test(p)));
  assert.ok(checkReview({ ...review, candidateSha256: { ...review.candidateSha256, pages: "9" } }, report, now).some(p => /exact candidate/.test(p)));
  assert.ok(checkReview({ ...review, reviewedAt: "2026-11-06T10:00:00.000Z" }, report, now).some(p => /future/.test(p)));
  assert.ok(checkReview({ ...review, decision: "pending" }, report, now).some(p => /not accepted/.test(p)));
});

test("validator: stale MCP catalog and locale-index entries are refused", () => {
  const pins = { yale: "new", mit: "same" }, parentPins = { yale: "old", mit: "same" };
  assert.deepEqual(staleCatalogRecords([{ summary: { entity: { slug: "mit" } }, recordSha256: "same" }], pins), []);
  assert.match(staleCatalogRecords([{ summary: { entity: { slug: "yale" } }, recordSha256: "old" }], pins)[0], /stale for yale/);
  assert.match(staleLocaleIndexEntries({ schools: { yale: { recordSha256: "old" }, mit: { recordSha256: "same" } } }, pins, parentPins)[0], /still binds yale/);
  assert.deepEqual(staleLocaleIndexEntries({ schools: { yale: { recordSha256: "new" } } }, pins, parentPins), []);
});

test("content:correct prepares and finalizes a real one-school correction as a content overlay", { timeout: 300_000 }, async (t) => {
  const work = mkdtempSync(path.join(tmpdir(), "uapt-content-correct-"));
  const saved = process.env.UAPT_CONTENT_ROOT;
  delete process.env.UAPT_CONTENT_ROOT;
  try {
    const file = path.join(work, "decisions.json");
    // A future publishedAt is refused before anything is written.
    writeFileSync(file, JSON.stringify(decisions({ publishedAt: "2099-01-01T00:00:00.000Z" })));
    await assert.rejects(prepareCorrection({ decisionsFile: file, out: path.join(work, "future"), source: { root: repoRoot } }), /in the future/);
    // An added claim shown in no topic is blocked by lint; the report and review packet are still written.
    const orphan = decisions(); delete orphan.schools["yale-university"].claims[1].topics;
    writeFileSync(file, JSON.stringify(orphan));
    const blocked = await prepareCorrection({ decisionsFile: file, out: path.join(work, "orphan"), source: { root: repoRoot } });
    assert.equal(blocked.ready, false);
    assert.ok(JSON.parse(readFileSync(path.join(work, "orphan/prepare-report.json"), "utf8")).lint.blocking.some((f: { code: string }) => f.code === "claim-without-topic"));
    await assert.rejects(finalizeCorrection({ candidate: path.join(work, "orphan"), reviewFile: file, out: path.join(work, "orphan-final") }), /did not pass prepare/);
    // Unknown statusOverrides keys are rejected rather than silently ignored.
    const badStatus = decisions();
    badStatus.schools["yale-university"].presentation = { statusOverrides: { nonexistent_topic: { status: "conditionally_allowed", en: "Depends", zh: "视情况" } } };
    writeFileSync(file, JSON.stringify(badStatus));
    await assert.rejects(prepareCorrection({ decisionsFile: file, out: path.join(work, "bad-status"), source: { root: repoRoot } }), /Topic nonexistent_topic is not on yale-university's page/);

    const withStatus = decisions();
    withStatus.schools["yale-university"].presentation = { statusOverrides: { disclosure: { status: "conditionally_allowed", en: "Depends on course", zh: "视课程而定" } } };
    writeFileSync(file, JSON.stringify(withStatus));
    const prepared = await prepareCorrection({ decisionsFile: file, out: path.join(work, "prepare"), source: { root: repoRoot } });
    assert.equal(prepared.ready, true, JSON.stringify(prepared));
    const candPages = readJsonLines(path.join(work, "prepare/candidate/pages.ndjson")).value;
    for (const locale of ["en", "zh"] as const) {
      const yaleSchool = candPages.locales[locale].schools.find((s: { slug: string }) => s.slug === "yale-university");
      const disc = yaleSchool.topics.find((t: { key: string }) => t.key === "disclosure");
      const yaleView = candPages.locales[locale].views["yale-university"];
      assert.equal(disc.status, "conditionally_allowed");
      assert.equal(disc.statusLabel, locale === "zh" ? "视课程而定" : "Depends on course");
      assert.deepEqual(yaleView.topicLabels["disclosure:status"], { en: "Depends on course", zh: "视课程而定" });
      assert.ok(yaleView.topicLabels.disclosure?.en && yaleView.topicLabels.disclosure?.zh, "topic title preserved");
      assert.equal("completenessReview" in yaleView, false, "candidate waits for independent review receipt");
    }
    const report = JSON.parse(readFileSync(path.join(work, "prepare/prepare-report.json"), "utf8"));
    assert.deepEqual(report.schools["yale-university"].addedClaimIds, ["yale-claim-test-unauthorized-use"]);
    assert.match(report.schools["yale-university"].previousRevisionId, /^qs|^v6-/);
    const template = JSON.parse(readFileSync(path.join(work, "prepare/review-template.json"), "utf8"));
    writeFileSync(path.join(work, "review.json"), JSON.stringify({ ...template, decision: "accepted", reviewer: "reviewer-run", reviewedAt: new Date().toISOString() }));
    const policy = path.join(work, "policy.json");
    writeFileSync(policy, JSON.stringify({ schemaVersion: "uapt-university-locale-index-policy-v1", sourceSha256: "1".repeat(64), globalCitationExceptions: {},
      schools: { "yale-university": { recordSha256: report.schools["yale-university"].previousRecordSha256, locales: ["en", "zh"], evidence: [] } } }));
    // Inspect the complete real overlay just before finalize removes its scratch tree.
    // Forward cleanup even if a revision assertion fails.
    const remove = MergedTree.prototype.remove;
    const cleanup = t.mock.method(MergedTree.prototype, "remove", function (this: MergedTree) {
      try {
        this.select();
        assert.deepEqual(checkRecordRevisions({ createdAt: new Date().toISOString() }), []);
        assert.ok(checkRecordRevisions({ createdAt: "2026-01-01T00:00:00.000Z" }).some(e => /after the release was built/.test(e)));
      } finally { remove.call(this); }
    });
    const finalized = await finalizeCorrection({ candidate: path.join(work, "prepare"), reviewFile: path.join(work, "review.json"), out: path.join(work, "final"), localeIndexPolicy: policy });
    const out = path.join(work, "final");
    for (const rel of ["overlay/data/public-v6-records/current.json", "overlay/data/public-change-history/current.json", "overlay/data/public-v6-change-overviews/current.json", "mcp/catalog.json", "decisions.json", "content-build.sh.txt"]) assert.ok(existsSync(path.join(out, rel)), rel);
    const finalReport = JSON.parse(readFileSync(path.join(out, "finalize-report.json"), "utf8"));
    const newRecord = finalReport.events[0] ? report.schools["yale-university"].recordSha256 : "";
    assert.equal(JSON.parse(readFileSync(path.join(out, "locale-index-policy.json"), "utf8")).schools["yale-university"].recordSha256, newRecord, "the locale-index entry moves with the record");
    assert.deepEqual(JSON.parse(readFileSync(path.join(out, "decisions.json"), "utf8")).correctedClaimIds, { "yale-university": ["yale-claim-7"] });
    assert.equal(finalized.revision, "v6-test-correction-yale");
    assert.equal(cleanup.mock.callCount(), 1, "the finalized tree must undergo revision checks");
  } finally {
    if (saved !== undefined) process.env.UAPT_CONTENT_ROOT = saved;
    resetContentRuntimeForTests();
    rmSync(work, { recursive: true, force: true });
  }
});

test("content:validate counts Cloudflare email placeholders in every spelling", () => {
  assert.equal(cloudflareEmailPlaceholders('{"t":"send to [email protected] or [email&#160;protected]"}'), 2);
  assert.equal(cloudflareEmailPlaceholders('{"t":"[email\\u00a0protected] and [email\u00a0protected]"}'), 2);
  assert.equal(cloudflareEmailPlaceholders('{"t":"help@alpha.edu; email protected data"}'), 0);
});

test("reextractedEvidence: only decoded addresses may differ, and only evidence of the same URL + raw hash changes", () => {
  const from = "Send the form to [email protected]. Or ask [email\u00a0protected] (x).";
  assert.equal(onlyDecodedEmails(from, "Send the form to graddean@berkeley.edu. Or ask a.b@x.org (x)."), true);
  assert.equal(onlyDecodedEmails(from, "Send the form to graddean@berkeley.edu. Or ask a.b@x.org (y)."), false, "other text changed");
  assert.equal(onlyDecodedEmails(from, "Send the form to graddean@berkeley.edu. Or ask [email protected] (x)."), false, "placeholder left");
  assert.equal(onlyDecodedEmails("no placeholder", "no placeholder"), false);
  const captures: any = { c: { sourceUrl: "https://a.edu/p", snapshotHash: "h".repeat(64) } };
  const page = { topics: [{ claims: [{ evidence: [{ url: "https://a.edu/p", hash: "h".repeat(64), quote: from }, { url: "https://a.edu/p", hash: "o".repeat(64), quote: from }] }] }],
    tools: [{ evidence: [{ sourceUrl: "https://a.edu/p", snapshotHash: "h".repeat(64), evidenceSnippet: from }] }] };
  assert.deepEqual(applyReextractedEvidence([{ capture: "c", from, to: "X" }], captures, [page]), [2]);
  assert.equal(page.topics[0].claims[0].evidence[1].quote, from, "another snapshot of the same URL keeps its quote");
  const decisions = (to: string, textSha256?: string) => ({ schemaVersion: "uapt-content-correction-v1", revision: "v6-test-fix", author: "a", changeSummary: { en: "e", zh: "z" },
    approval: { publication: "owner approved in chat" }, captures: { c: { sourceUrl: "https://a.edu/p", snapshotHash: "a".repeat(64), retrievedAt: "2026-11-22T00:00:00Z", citationTitle: "t", publisher: "p", sourceType: "official_guidance", packageId: "x", ...(textSha256 ? { textSha256 } : {}) } },
    schools: { s: { claims: [], presentation: { reextractedEvidence: [{ capture: "c", from, to }] } } } });
  assert.deepEqual(checkDecisions(decisions("Send the form to g@b.edu. Or ask a@b.org (x).", "b".repeat(64))), []);
  assert.match(checkDecisions(decisions("Send the form to g@b.edu. Or ask a@b.org (x).")).join("\n"), /textSha256/);
  assert.match(checkDecisions(decisions("Rewritten text", "b".repeat(64))).join("\n"), /only by decoded email addresses/);
});
