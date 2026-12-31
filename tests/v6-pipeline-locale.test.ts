import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pagesZhProblems, releaseZhReadingLookups, zhCoverageProblems } from "../scripts/v6-pipeline/locale-gate";

const KEYS = ["coursework", "exams"];
function view(overrides: Record<string, unknown> = {}) {
  const labels: Record<string, { en: string; zh: string }> = {};
  const summaries: Record<string, { en: string; zh: string }> = {};
  for (const k of KEYS) {
    labels[k] = { en: "Coursework", zh: "课程作业" };
    labels[`${k}:status`] = { en: "Allowed", zh: "允许" };
    summaries[k] = { en: "Summary", zh: "摘要" };
  }
  return {
    school: { topics: KEYS.map(key => ({ key })), additionalTopics: [] },
    topicLabels: labels, topicSummaries: summaries, topicScopes: structuredClone(summaries),
    hero: { title: { en: "Using AI", zh: "AI 使用指引" }, scope: { en: "Scope", zh: "范围" } },
    studentActions: {
      do: [{ en: "Ask first", zh: "先询问", claimIds: ["coursework:a"] }],
      dont: [{ en: "Do not paste data", zh: "不要粘贴数据", claimIds: ["privacy:b"] }],
      procedures: { appeal: ["academic_integrity:c"] },
      claims: { "coursework:a": { summaryZh: "课程规定" }, "privacy:b": { summaryZh: "隐私规定" }, "academic_integrity:c": { summaryZh: "申诉" } },
    },
    tools: [{ rawToolName: "Microsoft Copilot", description: "Licensed for students" }],
    toolDisplayCopy: { zh: { "Microsoft Copilot": { description: "学校提供" } } },
    ...overrides,
  };
}

test("a fully translated view passes", () => {
  assert.deepEqual(zhCoverageProblems(view()), []);
});

test("an evidence row linked from an action or procedure without summaryZh fails (batches 1-2)", () => {
  const v = view();
  delete (v.studentActions.claims as Record<string, { summaryZh?: string }>)["academic_integrity:c"].summaryZh;
  (v.studentActions.claims as Record<string, { summaryZh?: string }>)["privacy:b"].summaryZh = "Do not paste data";
  assert.deepEqual(zhCoverageProblems(v), [
    "evidence row without summaryZh (English on /zh/): academic_integrity:c",
    "evidence row without summaryZh (English on /zh/): privacy:b",
  ]);
});

test("missing topic, hero, action and tool Chinese are each reported", () => {
  const v = view({ hero: { title: { en: "x", zh: "" }, scope: { en: "y", zh: "范围" } }, toolDisplayCopy: { zh: {} } });
  v.topicSummaries.exams.zh = "";
  v.studentActions.do[0].zh = "";
  assert.deepEqual(zhCoverageProblems(v).sort(), ["hero.title.zh", "studentActions.do[0].zh", "toolDisplayCopy.zh: Microsoft Copilot", "topicSummaries.exams.zh"].sort());
});

test("pages check exempts only declared English-only schools", () => {
  const bad = view(); bad.hero.title.zh = "";
  const pages = { slugs: ["a", "b", "c"], englishOnlySlugs: ["b"], locales: { zh: { views: { a: view(), b: bad, c: bad } } } };
  assert.deepEqual(Object.keys(pagesZhProblems(pages)), ["c"]);
  assert.deepEqual(pagesZhProblems(pages, ["a"]), {});
});

test("the hero is not required where the page never renders it (v6_presentation_integration)", () => {
  const v = view({ hero: { title: { en: "Alpha University", zh: "Alpha University" }, scope: { en: "", zh: "" } } });
  assert.deepEqual(zhCoverageProblems(v).sort(), ["hero.scope.zh", "hero.title.zh"]);
  assert.deepEqual(zhCoverageProblems({ ...v, publication: { kind: "v6_presentation_integration" } }), []);
  assert.deepEqual(zhCoverageProblems({ ...v, publication: { kind: "scoped_record_correction" } }).sort(), ["hero.scope.zh", "hero.title.zh"]);
});

test("a topic without a view entry is covered by a Chinese school topic text, never by English", () => {
  const v = view();
  delete (v.topicScopes as Record<string, unknown>).exams;
  v.school.topics[1] = { key: "exams", scope: "全校考核；以任课教师规则为准。" } as never;
  assert.deepEqual(zhCoverageProblems(v), []);
  v.school.topics[1] = { key: "exams", scope: "University-wide assessment" } as never;
  assert.deepEqual(zhCoverageProblems(v), ["topicScopes.exams.zh"]);
});

test("tools: no prose needs no copy; historical_discovery ignores toolDisplayCopy and needs Chinese prose", () => {
  const prose = { rawToolName: "Microsoft Copilot", description: "Licensed for students", howToObtain: "Sign in", costToUser: "Free" };
  assert.deepEqual(zhCoverageProblems(view({ tools: [{ rawToolName: "Microsoft Copilot" }], toolDisplayCopy: { zh: {} } })), []);
  assert.deepEqual(zhCoverageProblems(view({ tools: [prose], toolDisplayCopy: { zh: {} } })), ["toolDisplayCopy.zh: Microsoft Copilot"]);
  const historical = view({ tools: [prose], toolDisplayMode: "historical_discovery" });
  assert.deepEqual(zhCoverageProblems(historical), ["tool discovery prose without Chinese (historical_discovery): Microsoft Copilot"]);
  const all = new Set([prose.description, prose.howToObtain, prose.costToUser]);
  assert.deepEqual(zhCoverageProblems(historical, s => all.has(s)), []);
  assert.deepEqual(zhCoverageProblems(historical, s => s === prose.description), ["tool discovery prose without Chinese (historical_discovery): Microsoft Copilot"]);
});

test("a reading-package translation covers English rows; without one the strict check is unchanged", () => {
  const v = view({ tools: [{ rawToolName: "Microsoft Copilot", description: "Licensed for students" }], toolDisplayCopy: { zh: {} } });
  const claims = v.studentActions.claims as Record<string, { text?: string; summaryZh?: string }>;
  claims["privacy:b"] = { text: "Do not upload personal data." };
  v.studentActions.do[0] = { en: "Ask first", zh: "", claimIds: ["coursework:a"] };
  const strict = ["evidence row without summaryZh (English on /zh/): privacy:b", "studentActions.do[0].zh", "toolDisplayCopy.zh: Microsoft Copilot"];
  assert.deepEqual(zhCoverageProblems(v).sort(), strict.sort());
  const accepted = new Set(["Do not upload personal data.", "Ask first", "Licensed for students"]);
  assert.deepEqual(zhCoverageProblems(v, s => accepted.has(s)), []);
  assert.deepEqual(zhCoverageProblems(v, s => s === "Ask first").sort(), strict.filter(p => !p.startsWith("studentActions")).sort());
});

test("pages audit lists slugs without any V6 page view; assemble (default) still fails them", () => {
  const pages = { slugs: ["a", "v5", "nozh"], locales: { en: { views: { a: view(), nozh: view() } }, zh: { views: { a: view() } } } };
  assert.deepEqual(pagesZhProblems(pages), { v5: ["no zh view"], nozh: ["no zh view"] });
  const listed: string[] = [];
  assert.deepEqual(pagesZhProblems(pages, undefined, { listSlugsWithoutViews: listed }), { nozh: ["no zh view"] });
  assert.deepEqual(listed, ["v5"]);
});

test("release reading lookups: hash-checked files, record basis, pinned record deltas", () => {
  const root = mkdtempSync(path.join(tmpdir(), "zh-reading-"));
  try {
    const sha = (v: string) => createHash("sha256").update(v).digest("hex");
    const put = (rel: string, value: unknown) => { const raw = JSON.stringify(value); mkdirSync(path.dirname(path.join(root, "translations", rel)), { recursive: true }); writeFileSync(path.join(root, "translations", rel), raw); return { path: rel, sha256: sha(raw) }; };
    const unit = (source: string, translation: string) => ({ [sha(source)]: { source, translation } });
    const basis = (n: string) => ({ recordSha256: n.repeat(64), originalEvidenceSha256: "e".repeat(64) });
    const shared = put("zh/_shared.json", { strings: unit("Shared label", "共享标签") });
    const a = put("zh/a.json", { slug: "a", ...basis("1"), strings: unit("Alpha row", "阿尔法行") });
    const b = put("zh/b.json", { slug: "b", ...basis("2"), strings: unit("Beta row", "贝塔行") });
    const bDelta = put("deltas/zh/b.json", { slug: "b", strings: unit("Beta new row", "贝塔新行") });
    const selection = { publicationApproved: true, shared: { zh: shared }, schools: { a: { zh: a }, b: { zh: b }, c: { zh: a } },
      supplemental: { recordDeltas: [{ receipt: { path: "deltas/review.json", sha256: "f".repeat(64) }, schools: { b: { parent: basis("2"), record: basis("3"), locales: { zh: bDelta } } } }] } };
    writeFileSync(path.join(root, "translations/current.json"), JSON.stringify(put("selection.json", selection)));
    const records = { a: "1".repeat(64), b: "3".repeat(64), c: "1".repeat(64), d: "4".repeat(64) };
    const unpinned = releaseZhReadingLookups(root, records);
    assert.deepEqual([unpinned.info.basisMismatch.sort(), unpinned.info.missing], [["b", "c"], ["d"]]);
    assert.equal(unpinned.lookups.a("Alpha row"), true);
    assert.equal(unpinned.lookups.a("Shared label"), true);
    assert.equal(unpinned.lookups.a("Beta row"), false);
    const pinned = releaseZhReadingLookups(root, records, ["f".repeat(64)]);
    assert.deepEqual(pinned.info.viaRecordDelta, ["b"]);
    assert.equal(pinned.lookups.b("Beta new row") && pinned.lookups.b("Beta row"), true);
    writeFileSync(path.join(root, "translations/zh/a.json"), "{}");
    assert.throws(() => releaseZhReadingLookups(root, records), /hash mismatch/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

import { createRequire } from "node:module";
import { attachGuideEvidence } from "../scripts/v6-pipeline/guide-evidence";
import { getLocalV6StudentActions, type LocalV6Bundle } from "../apps/web/lib/policy-v6-bundle";
import { presentationEvidenceHash } from "../apps/web/lib/policy-v6-presentation-evidence";
import { PolicyV6CompactGuide } from "../apps/web/components/policy-v6-compact-guide";
import { PolicyV6TopicEvidence } from "../apps/web/components/policy-v6-topic-evidence";
import type { LabTopic } from "../apps/web/lib/policy-v6";

test("a course action and a university appeal keep their own bilingual scopes in the same topic", () => {
  const web = createRequire(path.resolve("apps/web/package.json"));
  const { createElement } = web("react");
  const { renderToStaticMarkup } = web("react-dom/server");
  const topic = { key: "academic_integrity", scope: "Thesis only", claims: [], sources: [] } as unknown as LabTopic;
  const evidence = [{ quote: "Evidence", url: "https://example.edu/", language: "en", hash: "a".repeat(64), location: "p. 3" }];
  const source = [{ ...evidence[0], title: "Rules", retrievedAt: "2026-11-01T00:00:00Z" }];
  const bind = (id: string, scope: string, scopeZh: string) => attachGuideEvidence(topic, id,
    { id, scope, scopeZh, text: "Request guidance.", summaryZh: "请咨询。", claimType: "academic_integrity", evidence }, source);
  source[0].retrievedAt = "2026-11-01T10:03:00";
  assert.throws(() => bind("local", "Course", "课程"), /retrieval date/);
  source[0].retrievedAt = "2026-11-01T00:00:00+01:00";
  const act = bind("act", "Biology course", "生物课");
  const appeal = bind("appeal", "All students", "全校学生");
  assert.throws(() => bind("missing", "University", ""), /missing bilingual/);
  const guide = {
    name: "Example", slug: "ex", schoolFingerprint: "fp", recordSha256: createHash("sha256").update("[]").digest("hex"),
    scope: { en: "Guide", zh: "指南" }, do: [{ en: "Ask", zh: "询问", kind: "site_advice", claimIds: [act.id] }], dont: [],
    procedures: { investigation: [], outcomes: [], appeal: [appeal.id] }, claims: { [act.id]: act, [appeal.id]: appeal },
  };
  const bundle = { school: { name: "Example", slug: "ex", fingerprint: "fp", topics: [topic], additionalTopics: [] },
    claims: [], studentActions: guide } as unknown as LocalV6Bundle;
  assert.ok(getLocalV6StudentActions(bundle));
  assert.equal(topic.claims[0].checkedAt, source[0].retrievedAt);
  for (const locale of ["en", "zh"]) {
    const markup = renderToStaticMarkup(createElement(PolicyV6CompactGuide, { guide, locale }));
    assert.match(markup, locale === "zh" ? /全校学生/ : /All students/);
    assert.doesNotMatch(markup, /Thesis only/);
    const details = renderToStaticMarkup(createElement(PolicyV6TopicEvidence, { topic, locale }));
    assert.match(details, locale === "zh" ? /生物课/ : /Biology course/);
  }
  const scoped = (claimIds: string[]) => renderToStaticMarkup(createElement(PolicyV6CompactGuide, {
    guide: { ...guide, do: [{ ...guide.do[0], claimIds }] }, locale: "zh",
  }));
  assert.match(scoped([]), /指南/);
  assert.match(scoped([act.id, appeal.id]), /生物课；全校学生/);
  act.scope = topic.scope;
  assert.equal(getLocalV6StudentActions(bundle), undefined);
  act.scope = "Biology course";
  const before = presentationEvidenceHash(bundle);
  topic.claims[1].scopeZh = "仅限论文";
  assert.notEqual(presentationEvidenceHash(bundle), before);
  assert.equal(getLocalV6StudentActions(bundle), undefined);
  // Archived groups must still match the original topic scope.
  for (const row of [act, appeal, ...topic.claims]) { delete row.scope; delete row.scopeZh; }
  act.scope = appeal.scope = topic.scope;
  assert.ok(getLocalV6StudentActions(bundle));
  appeal.scope = "tampered";
  assert.equal(getLocalV6StudentActions(bundle), undefined);
});

test("invalid scope cannot mask an untranslated summary", () => {
  const v = view();
  Object.assign(v.studentActions.claims["privacy:b"], {scopeZh: "English", summaryZh: ""});
  assert.deepEqual(zhCoverageProblems(v), [
    "evidence row without Chinese scope: privacy:b",
    "evidence row without summaryZh (English on /zh/): privacy:b",
  ]);
});

import { type Batch, writeAssemblyReceipt } from "../scripts/v6-pipeline/batch";
import { acceptDraftTools, checkDraftReceipt, loaderCheckBytes } from "../scripts/v6-pipeline/draft-review";

test("accepted reviews cannot create an assembly receipt when content validation fails", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "assembly-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "assembly-receipt.json");
  const receipt = { decision: "accepted", revision: "rev-a" };
  assert.throws(() => writeAssemblyReceipt(file, { ok: false, errors: ["bad digest"] }, receipt), /bad digest/);
  assert.equal(existsSync(file), false);
  writeAssemblyReceipt(file, { ok: true, errors: [] }, receipt);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), receipt);
});

test("assembly rejects obsolete unreviewed drafts and mismatched reviewers, preserving batch 26 and 27", () => {
  const batch = { batchId: "batch26-20261228", mode: "add", review: { mode: "none" } } as Batch;
  const old = { decision: "not_reviewed", reviewer: "None (not independently reviewed; automatic gates only)" };
  checkDraftReceipt(batch, old);
  for (const batchId of ["batch28", "batch-36-20261229", "combined"]) {
    assert.throws(() => checkDraftReceipt({ ...batch, batchId }, old), /independent/);
    assert.throws(() => checkDraftReceipt({ ...batch, batchId, review: { mode: "independent" } },
      { decision: "accepted", reviewer: "unknown" }), /actual reviewer/);
  }
  for (const batchId of ["batch27", "batch28"]) {
    const reviewed = { ...batch, batchId, review: { mode: "independent" as const, reviewer: "model-a" } };
    const receipt = { decision: "accepted", reviewer: "model-a" };
    checkDraftReceipt(reviewed, receipt);
    assert.throws(() => checkDraftReceipt(reviewed, old));
    assert.throws(() => checkDraftReceipt(reviewed, { ...receipt, reviewer: "model-b" }));
  }
});

test("loader checks leave the frozen draft pending and detect changed claim bindings", () => {
  const claims = [{ reviewState: "needs_review" }];
  const recordSha256 = createHash("sha256").update(JSON.stringify(claims)).digest("hex");
  const draft = { claims, school: { snapshotStatus: "local_draft" }, studentActions: { recordSha256 }, candidateOnly: true };
  const bytes = Buffer.from(JSON.stringify(draft));
  const checked = JSON.parse(loaderCheckBytes(bytes).toString());
  assert.equal(checked.claims[0].reviewState, "agent_reviewed");
  assert.deepEqual(JSON.parse(bytes.toString()), draft);
  claims[0].reviewState = "rejected";
  assert.throws(() => loaderCheckBytes(Buffer.from(JSON.stringify(draft))));
});

test("only an accepted presentation can promote draft tools and rebind exact Chinese copy", () => {
  const digest = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex");
  const tool = { rawToolName: "Test", reviewState: "needs_review", evidence: [{ reviewState: "needs_review" }] };
  const draft = { school: { snapshotStatus: "local_draft" }, tools: [tool],
    toolDisplayCopy: { zh: { Test: { basisSha256: digest(tool) } } },
    editorialProjection: { reviewState: "pending_independent_presentation_review" } } as unknown as LocalV6Bundle;
  assert.throws(() => acceptDraftTools(draft));
  draft.editorialProjection!.reviewState = "accepted_presentation";
  const tampered = structuredClone(draft);
  tampered.tools[0].description = "Changed";
  assert.throws(() => acceptDraftTools(tampered), /Unbound/);
  acceptDraftTools(draft);
  assert.equal(tool.reviewState, "agent_reviewed");
  assert.equal(tool.evidence[0].reviewState, "agent_reviewed");
  assert.equal(draft.toolDisplayCopy!.zh.Test.basisSha256, digest(tool));
});
