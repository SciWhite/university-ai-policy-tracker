import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PolicyClaim } from "@uapt/shared";
import { displayDateEntries, formatDisplayDate } from "../apps/web/lib/display-dates";
import { countEvidenceSupport, formatEvidenceSupport } from "../apps/web/lib/evidence-support";
import { ClaimEvidenceCard } from "../apps/web/components/claim-evidence-card";
import { PolicyV6HeaderLocation } from "../apps/web/components/policy-v6-header-location";
import { PolicyV6TopicEvidence } from "../apps/web/components/policy-v6-topic-evidence";
import type { LabTopic } from "../apps/web/lib/policy-v6";

const HASH = "a".repeat(64);

function claim(overrides: Partial<PolicyClaim> = {}): PolicyClaim {
  const evidence = (url: string, retrievedAt?: string) => ({
    sourceUrl: url,
    sourceLanguage: "en",
    sourceSnapshotHash: HASH,
    evidenceSnippet: `Quoted text from ${url}.`,
    snippetLocation: "section 2, paragraph 1",
    retrievedAt,
    attribution: {
      sourceUrl: url,
      citationTitle: "Policy page",
      snapshotHash: HASH,
      sourceType: "official_policy_page" as const,
      official: true,
      sourceRights: "Official source text remains with the university.",
    },
  });
  return {
    id: "claim-1",
    entitySlug: "example-university",
    entityType: "university",
    claimType: "academic_integrity",
    claimText: "Students must disclose AI use.",
    confidence: 0.87,
    reviewState: "agent_reviewed",
    evidence: [
      evidence("https://example.edu/policy", "2026-09-14T08:00:00.000Z"),
      evidence("https://example.edu/policy", "2026-09-14T08:00:00.000Z"),
      evidence("https://example.edu/handbook"),
    ],
    ...overrides,
  } as PolicyClaim;
}

test("dates use one YYYY-MM-DD format and reject unreadable values", () => {
  assert.equal(formatDisplayDate("2026-10-12T23:30:00.000Z"), "2026-10-12");
  assert.equal(formatDisplayDate("2026-10-12"), "2026-10-12");
  assert.equal(formatDisplayDate("not a date"), undefined);
  assert.equal(formatDisplayDate(""), undefined);
  assert.equal(formatDisplayDate(undefined), undefined);
});

test("a missing check date says so and is never filled from the fetch date", () => {
  const zh = displayDateEntries({ fetchedAt: "2026-09-14T08:00:00.000Z", changedAt: "2026-08-01T00:00:00.000Z" }, "zh");
  assert.deepEqual(zh.map((entry) => entry.kind), ["checked", "changed", "fetched"]);
  assert.equal(zh[0].missing, true);
  assert.equal(zh[0].text, "核对日期暂缺");
  assert.equal(zh[0].dateTime, undefined);
  assert.equal(zh[2].text, "2026-09-14");

  const en = displayDateEntries({ fetchedAt: "2026-09-14T08:00:00.000Z" }, "en", { kinds: ["checked"] });
  assert.deepEqual(en.map((entry) => [entry.kind, entry.text]), [["checked", "Check date not recorded"]]);

  const all = displayDateEntries({ checkedAt: "2026-10-12T00:00:00Z", changedAt: "2026-10-01T00:00:00Z", fetchedAt: "2026-09-30T00:00:00Z", publishedAt: "2026-10-13T00:00:00Z" }, "en");
  assert.deepEqual(all.map((entry) => [entry.label, entry.text]), [
    ["Last checked", "2026-10-12"],
    ["Last changed", "2026-10-01"],
    ["Source retrieved", "2026-09-30"],
    ["Published", "2026-10-13"],
  ]);
  assert.equal(displayDateEntries({}, "en", { showMissingCheck: false }).length, 0);
});

test("evidence support counts excerpts and distinct sources", () => {
  const counts = countEvidenceSupport(claim().evidence);
  assert.deepEqual(counts, { excerpts: 3, sources: 2 });
  assert.equal(formatEvidenceSupport(counts, "en"), "3 excerpts from 2 sources");
  assert.equal(formatEvidenceSupport({ excerpts: 1, sources: 1 }, "en"), "1 excerpt from 1 source");
  assert.equal(formatEvidenceSupport(counts, "zh"), "3 条证据，来自 2 个来源");
});

test("claim cards show evidence support, not a confidence percentage", () => {
  for (const compact of [false, true]) {
    const html = renderToStaticMarkup(<ClaimEvidenceCard claim={claim()} locale="en" compact={compact} />);
    assert(!html.includes("87%"), "The confidence percentage must not be shown");
    assert(!/Confidence/i.test(html));
    assert(html.includes("3 excerpts from 2 sources"));
    assert(html.includes('data-evidence-support="3"'));
  }
  const hidden = renderToStaticMarkup(<ClaimEvidenceCard claim={claim()} locale="en" showEvidenceSupport={false} />);
  assert(!hidden.includes("data-evidence-support"));
  const mit = renderToStaticMarkup(<ClaimEvidenceCard claim={claim({ entitySlug: "massachusetts-institute-of-technology" })} locale="zh" />);
  assert(mit.includes("3 条证据，来自 2 个来源"));
  assert(!mit.includes("审核信号不代表准确率"), "The caveat about the removed percentage goes with it");
});

test("the compact card keeps the Reviewed label", () => {
  const html = renderToStaticMarkup(<ClaimEvidenceCard claim={claim()} locale="en" compact />);
  assert(html.includes('class="policy-v6-review"'));
});

test("claim cards label each date kind and show a missing check date", () => {
  const html = renderToStaticMarkup(<ClaimEvidenceCard claim={claim({ lastChangedAt: "2026-08-01T00:00:00.000Z" })} locale="zh" />);
  assert(html.includes('data-date-kind="checked" data-date-missing="true"'));
  assert(html.includes("核对日期暂缺"));
  assert(html.includes('<time dateTime="2026-08-01">2026-08-01</time>'));
  assert(html.includes('data-date-kind="fetched"'));
  assert(html.includes('<time dateTime="2026-09-14">2026-09-14</time>'));
  // The check date is not the fetch date.
  assert(!/data-date-kind="checked"[^]*?<time dateTime="2026-09-14"/.test(html.split('data-date-kind="changed"')[0]));

  const checked = renderToStaticMarkup(<ClaimEvidenceCard claim={claim({ lastCheckedAt: "2026-10-12T00:00:00.000Z" })} locale="en" compact />);
  assert(checked.includes("Last checked"));
  assert(checked.includes('<time dateTime="2026-10-12">2026-10-12</time>'));
  assert(!checked.includes("Check date not recorded"));
});

test("hashes and locators sit inside a closed technical-details section", () => {
  for (const compact of [false, true]) {
    const html = renderToStaticMarkup(<ClaimEvidenceCard claim={claim()} locale="en" compact={compact} />);
    const sections = html.split('<details class="technical-details" data-technical-details="true">');
    assert.equal(sections.length, 4, "One technical-details section per evidence item");
    assert(!sections[0].includes("aaaaaaaa"), "No hash outside technical details");
    assert(!sections[0].includes("section 2, paragraph 1"), "No locator outside technical details");
    for (const section of sections.slice(1)) {
      const details = section.split("</details>")[0];
      assert(details.includes("<summary>Technical details</summary>"));
      assert(details.includes("aaaaaaaa…"));
      assert(details.includes("section 2, paragraph 1"));
    }
    assert(!html.includes("<details open"));
  }
});

test("the record header keeps the check date and the change date apart", () => {
  const missing = renderToStaticMarkup(<PolicyV6HeaderLocation region="Ontario" country="Canada" changedAt="2026-08-01T00:00:00.000Z" locale="zh" />);
  assert(missing.includes("核对日期暂缺"));
  assert(missing.includes("最近变更"));
  assert(missing.includes('<time dateTime="2026-08-01">2026-08-01</time>'));
  const both = renderToStaticMarkup(<PolicyV6HeaderLocation region="Ontario" country="Canada" checkedAt="2026-10-12T00:00:00.000Z" changedAt="2026-08-01T00:00:00.000Z" locale="en" />);
  assert(both.includes("Last checked"));
  assert(both.includes('<time dateTime="2026-10-12">2026-10-12</time>'));
  assert(both.includes("Last changed"));
  assert(!both.includes("Check date not recorded"));
  const empty = renderToStaticMarkup(<PolicyV6HeaderLocation region="Ontario" country="Canada" checkedAt="" locale="en" />);
  assert(empty.includes("Check date not recorded"));
});

test("the reading view shows a missing check date without borrowing the retrieval date", () => {
  const topic = {
    key: "academic_integrity",
    claims: [
      { id: "claim-a", text: "Disclose AI use.", evidence: [{ quote: "Disclose any AI use.", url: "https://example.edu/policy", title: "Policy", language: "en", hash: "version-a", retrievedAt: "2026-09-14T08:00:00.000Z" }] },
      { id: "claim-gap", text: "Unresolved claim.", evidence: [] },
    ],
  } as unknown as LabTopic;
  const zh = renderToStaticMarkup(<PolicyV6TopicEvidence topic={topic} locale="zh" />);
  assert(zh.includes("来源采集日期: 2026-09-14"));
  assert(zh.includes("最近核对: 核对日期暂缺"));
  assert(!zh.includes("最近核对: 2026-09-14"));
  const en = renderToStaticMarkup(<PolicyV6TopicEvidence topic={topic} locale="en" />);
  assert(en.includes("Last checked: Check date not recorded"));
  const gap = en.split("Unresolved claim.")[1];
  assert(gap.includes("<summary>Technical details</summary>"));
  assert(!gap.split("<details")[0].includes("claim-gap"), "The claim ID sits inside technical details");
});
