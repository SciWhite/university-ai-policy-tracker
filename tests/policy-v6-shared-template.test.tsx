import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { parseHTML } from "linkedom";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { policySnapshotSchema } from "@uapt/shared";
import { PolicyV6Provider, PolicyV6Intro } from "../apps/web/components/policy-v6";
import { policyV6ClientData } from "../apps/web/lib/policy-v6-client-data";
import { PolicyV6RecordTopics } from "../apps/web/components/policy-v6-record-topics";
import { PolicyV6TopicEvidence, groupPolicyV6ReadingEvidence, policyV6ReadingSourceVersion } from "../apps/web/components/policy-v6-topic-evidence";
import { StudentPolicySnapshot } from "../apps/web/components/student-policy-snapshot";
import { getPolicyV6Data, type PolicyV6Data } from "../apps/web/lib/policy-v6";
import { bindPolicyV6ReadingEvidence } from "../apps/web/lib/policy-v6-reading-evidence";
import { publishedV6Slugs } from "../apps/web/lib/policy-v6-published-gate";
import { getV6PageInput } from "../apps/web/lib/policy-v6-page-input";
import { v6CorrectedSummary } from "../apps/web/lib/v6-effective-records";
import { getStagedPublicSummaryBySlug } from "../apps/web/lib/staged-public-data";
import { preservePolicyReferenceSearch } from "../apps/web/lib/policy-reference-preview";
(globalThis as typeof globalThis & { React: typeof React }).React = React;
const flag = process.env.UAPT_V6_PUBLISHED_PAGES;
before(() => { process.env.UAPT_V6_PUBLISHED_PAGES = "1"; });
after(() => { if (flag === undefined) delete process.env.UAPT_V6_PUBLISHED_PAGES; else process.env.UAPT_V6_PUBLISHED_PAGES = flag; });
const textHtml = (s: string) => renderToStaticMarkup(<p>{s}</p>).slice(3, -4);

type Topic = Parameters<typeof PolicyV6TopicEvidence>[0]["topic"];
function checkReader(document: Document, topic: Topic, context: string) {
  // Establish first-seen order directly from claims, independently of the renderer.
  type Quote = { text: string; language: string; claims: string[] };
  const expected: { title: string; url: string; version: string; quotes: Quote[] }[] = [];
  for (const claim of topic.claims) for (const evidence of claim.evidence) {
    const { url, title, language, quote: text } = evidence;
    const version = policyV6ReadingSourceVersion(evidence) ?? "unknown";
    let source = expected.find(s => s.url === url && s.version === version);
    if (!source) expected.push(source = { title: title ?? "", url, version, quotes: [] });
    let quote = version === "unknown" ? undefined : source.quotes.find(q => q.text === text && q.language === language);
    if (!quote) source.quotes.push(quote = { text, language, claims: [] });
    quote.claims.push(claim.id);
  }
  const sections = document.querySelectorAll(`section.policy-v6-readerSource[id^="reader-${topic.key}-source-"]`);
  const actual = Array.from(sections, (section, index) => {
    assert.equal(section.id, `reader-${topic.key}-source-${index}`, context);
    const quotes = Array.from(section.querySelectorAll("article"), article => {
      const claims = Array.from(article.querySelectorAll("[data-reader-claim-id]"), el => el.getAttribute("data-reader-claim-id"));
      assert.equal(article.getAttribute("data-evidence-binding-count"), String(claims.length), context);
      const paragraphs = article.querySelectorAll("blockquote p");
      assert.equal(paragraphs.length, 1, context);
      return { text: paragraphs[0].textContent, language: paragraphs[0].getAttribute("lang"), claims };
    });
    return { title: section.querySelector("h4")?.textContent, url: section.querySelector("a.policy-v6-readerSourceLink")?.getAttribute("href"),
      version: section.querySelector("[data-source-version]")?.getAttribute("data-source-version"), quotes };
  });
  assert.deepEqual(actual, expected, context);
}

test("reader rejects missing, misquoted, misbound and reordered evidence despite duplicate text elsewhere", async () => {
  const topic = structuredClone((await getPolicyV6Data("en", "purdue-university")).schools[0].topics[0]);
  const claim = topic.claims[0], evidence = claim.evidence[0];
  topic.claims = [{ ...claim, evidence: ["ChatGPT & AI", "Second"].map(quote => ({ ...evidence, quote })) }];
  const html = renderToStaticMarkup(<PolicyV6TopicEvidence topic={topic} locale="en" />);
  const parse = () => parseHTML(html + "<p>ChatGPT &amp; AI</p>").document;
  checkReader(parse(), topic, "original");
  for (const mutate of [
    (doc: Document) => doc.querySelector("article")!.remove(),
    (doc: Document) => { doc.querySelector("blockquote p")!.textContent = "ChatGPT or AI"; },
    (doc: Document) => doc.querySelector("[data-reader-claim-id]")!.setAttribute("data-reader-claim-id", "wrong"),
    (doc: Document) => doc.querySelector(".policy-v6-readerSourceLink")!.setAttribute("href", "https://wrong.invalid/"),
    (doc: Document) => doc.querySelector("[data-source-version]")!.setAttribute("data-source-version", "wrong"),
    (doc: Document) => doc.querySelectorAll("article")[1].after(doc.querySelector("article")!)
  ]) {
    const doc = parse();
    mutate(doc);
    assert.throws(() => checkReader(doc, topic, "mutation"), { name: "AssertionError" });
  }
});

test("all published V6 schools and enabled locales share the default reading presentation without changing content", async () => {
  const kinds = new Set<string>();
  for (const slug of publishedV6Slugs()) for (const locale of ["en", "zh", "fr", "pl", "es", "nl", "ms"] as const) {
    const input = getV6PageInput(slug, locale); kinds.add(input.kind);
    const source = await getPolicyV6Data(locale, slug);
    const frozen = JSON.stringify(source);
    const originalClaims = input.bundle?.claims ?? input.evidence?.record.claims ?? v6CorrectedSummary(slug)?.claims ?? [];
    const data = bindPolicyV6ReadingEvidence(source, originalClaims);
    const school = data.schools.find(s => s.slug === slug)!;
    const html = renderToStaticMarkup(<PolicyV6Provider data={policyV6ClientData(data)}><PolicyV6Intro /><PolicyV6RecordTopics data={data} /></PolicyV6Provider>);
    const { document } = parseHTML(html);
    assert(html.includes('data-v6-reading-layout="true"'), `${slug}/${locale}`);

    for (const topic of [...school.topics, ...school.additionalTopics]) {
      const cited = topic.claims.some(claim => claim.evidence.some(e => e.quote.trim() && e.url));
      if (["coursework", "disclosure", "privacy_data", "approved_tools"].includes(topic.key)) {
        assert.equal(html.includes(`href="#snapshot-${topic.key}"`), cited, slug);
      }
      assert.equal(Boolean(document.getElementById(`snapshot-${topic.key}`)), cited, slug);
      if (!cited) continue;
      const readthrough = data.studentActions?.topics?.[topic.key];
      assert(html.includes(textHtml(readthrough ? (locale === "zh" ? readthrough.zh : readthrough.en) : topic.summary)), `${slug}/${locale}/${topic.key}: summary`);
      assert(html.includes(textHtml(topic.statusLabel)));
      if (!readthrough) assert(html.includes(textHtml(topic.scope)), `${slug}/${locale}/${topic.key}: scope`);
      else assert(html.includes(textHtml(locale === "zh" ? readthrough.meaningZh : readthrough.meaningEn)));
      assert(html.includes(`id="snapshot-scope-${topic.key}"`));
      const groups = groupPolicyV6ReadingEvidence(topic);
      const actual = groups.flatMap(g => [...g.quotations.values()].flat());
      const original = topic.claims.flatMap(claim => claim.evidence.map((evidence, index) => ({ claim, evidence, index })));
      const id = (v: typeof original[number]) => JSON.stringify([v.claim.id, v.claim.text, v.claim.checkedAt, v.index, v.evidence]);
      assert.deepEqual(actual.map(id).sort(), original.map(id).sort());
      checkReader(document, topic, `${slug}/${locale}/${topic.key}`);
      const oldTopic = [...source.schools[0].topics, ...source.schools[0].additionalTopics].find(t => t.key === topic.key)!;
      oldTopic.claims.forEach((claim, ci) => claim.evidence.forEach((e, ei) => {
        if (e.hash) assert.equal(topic.claims[ci].evidence[ei].hash, e.hash, "Bound source versions must never be repinned");
      }));
    }
    assert.equal(JSON.stringify(source), frozen);
  }
  assert.deepEqual([...kinds].sort(), ["bundle", "evidence", "record"]);
});

test("validated full-source versions stay bound while missing versions never borrow a topic URL hash", async () => {
  const source = await getPolicyV6Data("en", "purdue-university");
  const input = getV6PageInput("purdue-university", "en");
  const data = bindPolicyV6ReadingEvidence(source, input.bundle!.claims);
  const before = source.schools[0].topics.flatMap(t => t.claims).flatMap(c => c.evidence).filter(e => e.hash);
  const after = data.schools[0].topics.flatMap(t => t.claims).flatMap(c => c.evidence).filter(e => e.hash);
  assert(before.length > 0);
  assert.deepEqual(after.filter(e => before.some(b => JSON.stringify(b) === JSON.stringify(e))), before);
  const topic = structuredClone(data.schools[0].topics[0]);
  const e = topic.claims[0].evidence[0];
  delete e.hash;
  topic.claims = [{ ...topic.claims[0], id: "unmatched-original-object", evidence: [e, { ...e }] }];
  const isolated: PolicyV6Data = { ...data, schools: [{ ...data.schools[0], topics: [topic], additionalTopics: [] }] };
  const bound = bindPolicyV6ReadingEvidence(isolated, []);
  assert(bound.schools[0].topics[0].claims[0].evidence.every(e => e.hash === undefined));
  assert.equal(groupPolicyV6ReadingEvidence(bound.schools[0].topics[0]).reduce((n, g) => n + g.quotations.size, 0), 2);
  assert(renderToStaticMarkup(<PolicyV6TopicEvidence topic={bound.schools[0].topics[0]} locale="en" />).includes('data-source-version="unknown"'));
});

test("strong snapshot adapter preserves roles and original policy while using shared versioned readers", async () => {
  const snapshot = policySnapshotSchema.parse(JSON.parse(readFileSync("examples/fixtures/policy-snapshot-v1-bristol.json", "utf8")));
  const summary = await getStagedPublicSummaryBySlug(snapshot.universitySlug); assert(summary);
  for (const role of ["student", "instructor", "researcher", "staff"] as const) {
    const data = await getPolicyV6Data("en", snapshot.universitySlug);
    const markup = renderToStaticMarkup(<PolicyV6Provider data={data}><StudentPolicySnapshot claims={summary.claims} entitySlug={snapshot.universitySlug} snapshot={snapshot} role={role} uiLab guidanceInHero /></PolicyV6Provider>);
    assert(markup.includes('data-snapshot-role="student"'), "Student-only audience guard must survive the shared layout");
    assert(markup.includes('data-source-version="'));
    assert(markup.includes('id="snapshot-scope-coursework"'));
    for (const d of snapshot.dimensions) assert(markup.includes(textHtml(d.summary)));
  }
});

test("locale navigation normalizes old pilot links and keeps comparison state on every V6 school", () => {
  for (const slug of ["harvard-university", "purdue-university", "peking-university", "university-of-toronto"]) {
    const url = new URL(preservePolicyReferenceSearch(`/zh/universities/${slug}`, "?layout=v6&compare=harvard-university,purdue-university&view=compare&differences=1", "production"), "https://example.invalid");
    assert.equal(url.searchParams.get("layout"), "v6");
    assert.equal(url.searchParams.get("differences"), "1");
    assert.equal(url.searchParams.get("view"), "compare");
  }
});
