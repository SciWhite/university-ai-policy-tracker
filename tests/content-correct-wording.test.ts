import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { applyClaims, checkDecisions, rebindAnalysis, updateSchoolTopics, updateView, type CorrectionDecisions, type PageContext, type ToolCardDecision } from "../scripts/content-release/correction-apply";

/** Wording-only corrections (V6 quality recheck, 2026-11-26): keep quotes, move the change date, keep curated tool cards. */
const old = { id: "c1", entitySlug: "x", entityType: "university", claimType: "ai_tool_treatment", claimText: "Tool A is listed. Derived availability: allowed. Derived endorsement type: officially endorsed.",
  confidence: 0.9, reviewState: "agent_reviewed", lastCheckedAt: "2026-10-01T00:00:00Z", lastChangedAt: "2026-10-01T00:00:00Z",
  evidence: [{ evidenceSnippet: "Tool A", sourceUrl: "https://x.example/a", retrievedAt: "2026-09-30T00:00:00Z" }, { evidenceSnippet: "Tool A again", sourceUrl: "https://x.example/b" }] };
const decisions = (claim: Record<string, unknown>): CorrectionDecisions => ({ schemaVersion: "uapt-content-correction-v1", revision: "v6-test-wording", author: "a",
  changeSummary: { en: "e", zh: "z" }, approval: { publication: "LOCAL TEST ONLY" }, captures: {}, schools: { x: { claims: [claim as never] } } } as CorrectionDecisions);

test("a wording-only correction keeps every quote, moves lastChangedAt and keeps a checked date", () => {
  const summary = { claims: [structuredClone(old)], officialSources: [], summary: "s", entity: {}, lastCheckedAt: "2026-09-01T00:00:00Z" };
  const d = decisions({ action: "correct", id: "c1", claimType: "ai_tool_treatment", claimText: "Tool A is listed.", confidence: 0.9, evidence: [], keepAllEvidence: true });
  assert.deepEqual(checkDecisions(d), []);
  applyClaims(d, "x", summary, "2026-11-26T00:00:00.000Z");
  const next = summary.claims[0];
  assert.equal(next.claimText, "Tool A is listed.");
  assert.deepEqual(next.evidence, old.evidence, "quotes unchanged");
  assert.equal(next.lastChangedAt, "2026-11-26T00:00:00.000Z");
  assert.equal(next.lastCheckedAt, "2026-09-30T00:00:00Z", "checked date = newest capture time");
  assert.equal(summary.lastCheckedAt, "2026-09-30T00:00:00Z", "record not checked before its evidence");
  const noTimes = { ...structuredClone(old), evidence: [{ evidenceSnippet: "Tool A", sourceUrl: "https://x.example/a" }] };
  const s2 = { claims: [noTimes], officialSources: [], summary: "s", entity: {} };
  applyClaims(d, "x", s2, "2026-11-26T00:00:00.000Z");
  assert.equal(s2.claims[0].lastCheckedAt, old.lastCheckedAt, "evidence without capture times keeps the checked date");
  assert.notEqual(checkDecisions(decisions({ action: "correct", id: "c1", claimType: "t", claimText: "x", confidence: 1, keepAllEvidence: true })).length, 0, "missing evidence array is reported, not thrown");
});

test("tool cards: kept unless a tool decision names them; an empty view gets the record's tools", () => {
  const recordTools = [{ rawToolName: "A", description: "record A" }, { rawToolName: "B", description: "record B" }];
  const ctx = (touched: string[]): PageContext => ({ slug: "x", revision: "r", summary: { claims: [], officialSources: [] }, tools: recordTools, changed: new Set(), added: [], renamed: {}, ps: {},
    toolsTouched: touched.length > 0, touchedTools: new Set(touched) });
  const view = () => ({ tools: [{ rawToolName: "A", description: "curated A", relationship: "listed" }], school: {}, claims: [] });
  const kept = view(); updateView(ctx([]), kept, {}, "f");
  assert.deepEqual(kept.tools, view().tools);
  const touched = view(); updateView(ctx(["A"]), touched, {}, "f");
  assert.deepEqual(touched.tools, [{ rawToolName: "A", description: "record A", relationship: "listed" }]);
  const empty = { tools: [], school: {}, claims: [] }; updateView(ctx([]), empty, {}, "f");
  assert.equal(empty.tools.length, 2);
});

test("a changed tool card carries its own wording, its parent evidence and a rebound Chinese copy", () => {
  const evidence = (snippet: string) => ({ sourceUrl: "https://x.example/a", evidenceSnippet: snippet, snapshotHash: "a".repeat(64), reviewState: "agent_reviewed" });
  const card = { rawToolName: "Tool A", tool: "chatgpt", description: "Curated text.", howToObtain: "Sign in.", costToUser: "Free.", evidence: [evidence("old quote")] };
  const zh = { description: "旧说明。", howToObtain: "登录。", costToUser: "免费。" };
  const sha = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
  const view = () => ({ tools: [structuredClone(card)], toolDisplayCopy: { zh: { "Tool A": { ...zh, basisSha256: sha(card) } } }, claims: [], sources: [] }) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const record = { ...structuredClone(card), description: "Short record text.", evidence: [evidence("new quote")] };
  const ctx = (toolCards?: Record<string, ToolCardDecision>): PageContext => ({ slug: "x", revision: "r2", summary: { claims: [], officialSources: [] }, tools: [record],
    changed: new Set(), added: [], renamed: {}, ps: toolCards ? { toolCards } : {}, toolsTouched: true, touchedTools: new Set(["Tool A"]) });
  assert.throws(() => updateView(ctx(), view(), { fingerprint: "n" }, "p"), /needs its Chinese copy/, "a stale Chinese card is refused");
  const next = view();
  updateView(ctx({ "Tool A": { set: { description: "Curated text. New fact." }, keepParentEvidence: true, zh: { ...zh, description: "新说明。" } } }), next, { fingerprint: "n" }, "p");
  assert.equal(next.tools[0].description, "Curated text. New fact.");
  assert.deepEqual(next.tools[0].evidence.map((e: { evidenceSnippet: string }) => e.evidenceSnippet), ["old quote", "new quote"]);
  assert.equal(next.toolDisplayCopy.zh["Tool A"].description, "新说明。");
  assert.equal(next.toolDisplayCopy.zh["Tool A"].basisSha256, sha(next.tools[0]));
  assert.throws(() => updateView(ctx({ "Tool B": { set: { description: "x" } } }), view(), { fingerprint: "n" }, "p"), /Tool card Tool B missing/);
  const bad = decisions({ action: "correct", id: "c1", claimType: "ai_tool_treatment", claimText: "t", confidence: 0.9, evidence: [], keepAllEvidence: true });
  bad.schools.x.presentation = { toolCards: { "Tool A": { zh: { description: "English", howToObtain: "登录。", costToUser: "免费。" } } } };
  assert.ok(checkDecisions(bad).some(p => /toolCards\/Tool A: zh\.description must be Chinese/.test(p)));
});

test("a comparison summary that cites a corrected claim needs a decision", () => {
  const records = () => ({ analysisOverrides: { x: { recordSha256: "old", dimensions: { exams: { claimIds: ["c1"], status: "allowed", summary: "Old." }, coursework: { claimIds: ["c2"], status: "allowed", summary: "Same." } } } } });
  assert.throws(() => rebindAnalysis(records(), "x", "new", ["c1"]), /analysisSummaries for exams/);
  const next = records();
  rebindAnalysis(next, "x", "new", ["c1"], { exams: "New." });
  assert.deepEqual([next.analysisOverrides.x.recordSha256, next.analysisOverrides.x.dimensions.exams.summary, next.analysisOverrides.x.dimensions.coursework.summary], ["new", "New.", "Same."]);
  assert.throws(() => rebindAnalysis(records(), "x", "new", [], { missing: "New." }), /names no current comparison summary/);
});

test("a reworded evidence group rewrites the student-guide row that quotes it", () => {
  const group = { id: "g1", text: "Old rule.", evidence: [{ quote: "old", url: "https://x.example/a", title: "T", language: "en", location: "l", retrievedAt: "2026-11-01T00:00:00Z", hash: "a".repeat(64) }] };
  const topic = { key: "coursework", claims: [{ ...group, checkedAt: "2026-11-02T00:00:00Z" }], evidenceScope: "Old scope.", sources: [], summary: "s", status: "allowed" };
  const row = { id: "coursework:g1", text: "Old rule.", summaryZh: "旧规则。", claimType: "teaching", evidence: [], basisObjectType: "presentation_evidence", basisRef: { topicKey: "coursework", groupId: "g1" } };
  const run = (change: Record<string, unknown>, evidenceScopes?: Record<string, string>) => {
    const school = { topics: [structuredClone(topic)], additionalTopics: [], fingerprint: "o" };
    const view = { tools: [], claims: [], sources: [], studentActions: { do: [], dont: [], procedures: {}, claims: { [row.id]: structuredClone(row) } } };
    const ctx = { slug: "x", revision: "r2", summary: { claims: [], officialSources: [] }, tools: [], changed: new Set<string>(), added: [], renamed: {}, toolsTouched: false,
      ps: { ...(evidenceScopes ? { evidenceScopes } : {}), replacePresentationEvidence: [{ topic: "coursework", claimId: "g1", evidenceIndex: "all", withAll: [{ ...group.evidence[0], quote: "new" }], ...change }] } } as PageContext;
    updateSchoolTopics(ctx, school, "en"); updateView(ctx, view, school, "p");
    return { ...view.studentActions.claims[row.id], topic: school.topics[0] };
  };
  const next = run({ text: "New rule.", textZh: "新规则。" });
  assert.deepEqual([next.text, next.summaryZh, (next.evidence[0] as unknown as { quote: string }).quote], ["New rule.", "新规则。", "new"]);
  assert.equal(next.topic.claims[0].checkedAt, "2026-11-02T00:00:00Z", "an older capture never moves the check date back");
  const later = run({ withAll: [{ ...group.evidence[0], quote: "new", retrievedAt: "2026-12-26T00:00:00Z" }] }, { coursework: "New scope." }) as typeof next & { scope?: string };
  assert.deepEqual([later.topic.claims[0].checkedAt, later.topic.evidenceScope, later.scope], ["2026-12-26T00:00:00Z", "New scope.", "New scope."]);
  assert.throws(() => run({ text: "New rule." }), /needs textZh/);
});
