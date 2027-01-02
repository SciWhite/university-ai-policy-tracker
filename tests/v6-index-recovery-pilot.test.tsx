import React from "react";
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  V6_INDEX_RECOVERY_CONTROL_SLUGS,
  V6_INDEX_RECOVERY_PILOT_ENTRIES,
  V6_INDEX_RECOVERY_PILOT_SLUGS,
  getV6IndexRecoveryLead,
  getV6IndexRecoveryMetaDescription,
} from "../apps/web/lib/v6-index-recovery-pilot";
import { universityPolicySeo, universityPolicyStructuredData } from "../apps/web/lib/university-policy-seo";
import { buildPolicyV6SeoTitle } from "../apps/web/lib/policy-v6-seo-title";
import { v6CorrectedSummary } from "../apps/web/lib/v6-effective-records";
import { PolicyV6Intro, PolicyV6Provider } from "../apps/web/components/policy-v6";
import type { PolicyV6ClientData } from "../apps/web/lib/policy-v6-client-data";

(globalThis as typeof globalThis & { React: typeof React }).React = React;
process.env.UAPT_V6_PUBLISHED_PAGES = "1";

test("pilot (15) and control (15) cohorts are disjoint and meet length and uniqueness budgets", () => {
  assert.equal(V6_INDEX_RECOVERY_PILOT_SLUGS.length, 15);
  assert.equal(V6_INDEX_RECOVERY_CONTROL_SLUGS.length, 15);

  const controlSet = new Set<string>(V6_INDEX_RECOVERY_CONTROL_SLUGS);
  const enDescriptions = new Set<string>();
  const zhDescriptions = new Set<string>();

  for (const slug of V6_INDEX_RECOVERY_PILOT_SLUGS) {
    assert.equal(controlSet.has(slug), false, `${slug} must not be in both pilot and control`);
    const entry = V6_INDEX_RECOVERY_PILOT_ENTRIES[slug];
    assert.ok(entry.evidenceClaimIds.length >= 2, `${slug} needs explicit evidenceClaimIds`);

    const enLen = Array.from(entry.metaDescription.en).length;
    const zhLen = Array.from(entry.metaDescription.zh).length;
    assert.ok(enLen >= 80 && enLen <= 165, `${slug} EN metaDescription length ${enLen} out of 80..165`);
    assert.ok(zhLen >= 40 && zhLen <= 105, `${slug} ZH metaDescription length ${zhLen} out of 40..105`);
    assert.ok(entry.metaDescription.zh.includes("官方来源"), `${slug} ZH metaDescription must cite 官方来源`);

    assert.ok(entry.leadSummary.en.length >= 120, `${slug} EN leadSummary too short`);
    assert.ok(entry.leadSummary.zh.length >= 60, `${slug} ZH leadSummary too short`);

    assert.equal(enDescriptions.has(entry.metaDescription.en), false, `duplicate EN description: ${slug}`);
    assert.equal(zhDescriptions.has(entry.metaDescription.zh), false, `duplicate ZH description: ${slug}`);
    enDescriptions.add(entry.metaDescription.en);
    zhDescriptions.add(entry.metaDescription.zh);
  }
});

test("universityPolicySeo uses unique pilot descriptions, preserves V6 title contract, and keeps controls unchanged", () => {
  for (const slug of ["ucl", "kcl", "university-of-glasgow", "the-hong-kong-polytechnic-university"] as const) {
    const summary = v6CorrectedSummary(slug)!;
    assert.ok(summary, `expected summary for ${slug}`);
    for (const locale of ["en", "zh"] as const) {
      const seo = universityPolicySeo(summary, locale);
      const ld = universityPolicyStructuredData(summary, locale);
      // Title contract (docs/policy-v6-integration-guide.md:63) stays intact.
      assert.equal(seo.title, buildPolicyV6SeoTitle(slug, summary.entity.name, locale));
      // Unique pilot description replaces the generic template and syncs to JSON-LD.
      assert.equal(seo.description, V6_INDEX_RECOVERY_PILOT_ENTRIES[slug].metaDescription[locale]);
      assert.equal(ld.description, seo.description);
      assert.equal(ld.mainEntity.description, seo.description);
      assert.doesNotMatch(seo.description, /Course, assessment and unit conditions remain distinct/);
    }
    // Fail-closed on generalRules notice pages and empty-claim summaries.
    assert.equal(getV6IndexRecoveryMetaDescription(slug, "en", { generalRules: true, claimCount: 5 }), undefined);
    assert.equal(getV6IndexRecoveryMetaDescription(slug, "en", { generalRules: false, claimCount: 0 }), undefined);
    assert.match(universityPolicySeo(summary, "en", true).description, /Explore rules and official sources/);
  }

  // Control schools stay strictly on the existing template.
  for (const controlSlug of ["imperial-college-london", "manchester", "university-of-bristol"] as const) {
    const summary = v6CorrectedSummary(controlSlug)!;
    const seo = universityPolicySeo(summary, "en");
    assert.match(seo.description, /^Explore .+AI policy record, reviewed claims and official sources\./);
  }
});

test("PolicyV6Intro renders SSR pilot lead only for pilot schools and never for control or generalRules pages", () => {
  const makeClientData = (slug: string, locale: "en" | "zh", generalRules = false): PolicyV6ClientData => ({
    currentSlug: slug,
    locale,
    published: true,
    generalRules,
    schools: [
      {
        slug,
        name: slug,
        revision: "v6-test",
        checkedAt: "2026-12-30",
        snapshotStatus: "published_reviewed_page_supplement",
        topics: [
          {
            key: "coursework",
            title: "Coursework",
            status: "conditionally_allowed",
            statusLabel: "Conditions apply",
            summary: "Sample summary",
            sources: [],
          },
        ],
        additionalTopics: [],
      },
    ],
  });

  const uclEn = renderToStaticMarkup(
    <PolicyV6Provider data={makeClientData("ucl", "en")}>
      <PolicyV6Intro />
    </PolicyV6Provider>
  );
  assert.match(uclEn, /data-v6-pilot-lead="ucl"/);
  assert.ok(uclEn.includes(V6_INDEX_RECOVERY_PILOT_ENTRIES.ucl.leadSummary.en));

  const uclZh = renderToStaticMarkup(
    <PolicyV6Provider data={makeClientData("ucl", "zh")}>
      <PolicyV6Intro />
    </PolicyV6Provider>
  );
  assert.match(uclZh, /data-v6-pilot-lead="ucl"/);
  assert.ok(uclZh.includes(V6_INDEX_RECOVERY_PILOT_ENTRIES.ucl.leadSummary.zh));

  const uclGeneralRules = renderToStaticMarkup(
    <PolicyV6Provider data={makeClientData("ucl", "en", true)}>
      <PolicyV6Intro />
    </PolicyV6Provider>
  );
  assert.doesNotMatch(uclGeneralRules, /data-v6-pilot-lead/);

  const controlHtml = renderToStaticMarkup(
    <PolicyV6Provider data={makeClientData("imperial-college-london", "en")}>
      <PolicyV6Intro />
    </PolicyV6Provider>
  );
  assert.doesNotMatch(controlHtml, /data-v6-pilot-lead/);
  assert.equal(getV6IndexRecoveryLead("imperial-college-london", "en", { hasTopics: true }), undefined);
});
