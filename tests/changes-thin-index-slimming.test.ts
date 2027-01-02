import assert from "node:assert/strict";
import test from "node:test";
import {
  isMaintenanceOnlyChangeCategories,
  isMaintenanceOnlyChangeHistory,
  isMaintenanceOnlyChangeItems,
} from "../apps/web/lib/change-index-policy";
import { generateMetadata as generateChangeDetailMetadata } from "../apps/web/app/(default)/changes/[releaseId]/page";
import { generateMetadata as generateSchoolChangeMetadata } from "../apps/web/app/(default)/changes/[releaseId]/[slug]/page";
import { buildSitemapSection } from "../apps/web/lib/sitemap-sections";

process.env.UAPT_V6_PUBLISHED_PAGES = "1";

test("maintenance-only classifier distinguishes thin maintenance/page updates from substantive claim changes", () => {
  assert.equal(isMaintenanceOnlyChangeCategories(["page_update"]), true);
  assert.equal(isMaintenanceOnlyChangeCategories(["record_maintenance"]), true);
  assert.equal(isMaintenanceOnlyChangeCategories(["source_update"]), true);
  assert.equal(isMaintenanceOnlyChangeCategories(["page_update", "source_update"]), true);
  assert.equal(isMaintenanceOnlyChangeCategories([]), false);

  assert.equal(isMaintenanceOnlyChangeCategories(["tracker_addition"]), false);
  assert.equal(isMaintenanceOnlyChangeCategories(["source_update", "tracker_addition"]), false);
  assert.equal(isMaintenanceOnlyChangeCategories(["tracker_correction"]), false);
  assert.equal(isMaintenanceOnlyChangeCategories(["tracker_text_change"]), false);
  assert.equal(isMaintenanceOnlyChangeCategories(["held"]), false);
  assert.equal(isMaintenanceOnlyChangeCategories(["historical_unclassified"]), false);

  assert.equal(isMaintenanceOnlyChangeItems([{ category: "page_update" }]), true);
  assert.equal(
    isMaintenanceOnlyChangeItems([{ category: "source_update" }, { category: "tracker_correction" }]),
    false
  );

  assert.equal(
    isMaintenanceOnlyChangeHistory([{ items: [{ category: "page_update" }] }, { items: [{ category: "record_maintenance" }] }]),
    true
  );
  assert.equal(
    isMaintenanceOnlyChangeHistory([{ items: [{ category: "page_update" }] }, { items: [{ category: "tracker_addition" }] }]),
    false
  );
});

test("thin maintenance-only change routes emit noindex,follow while keeping canonical and accessible metadata", async () => {
  // V6 presentation-only release note (no substantive claim diffs)
  const v6ReleaseMeta = await generateChangeDetailMetadata({
    params: Promise.resolve({ releaseId: "qs51-70-v6-presentation-20261025" }),
  });
  assert.deepEqual(v6ReleaseMeta.robots, { index: false, follow: true });
  assert.ok(String(v6ReleaseMeta.alternates?.canonical).endsWith("/changes/qs51-70-v6-presentation-20261025"));

  // V6 presentation-only per-school event page
  const v6SchoolEventMeta = await generateSchoolChangeMetadata({
    params: Promise.resolve({
      releaseId: "v6-qs101-120-presentation-20261028",
      slug: "brown-university",
    }),
  });
  assert.deepEqual(v6SchoolEventMeta.robots, { index: false, follow: true });
  assert.ok(
    String(v6SchoolEventMeta.alternates?.canonical).endsWith(
      "/changes/v6-qs101-120-presentation-20261028/brown-university"
    )
  );
});

test("substantive claim-change routes remain indexable", async () => {
  // School history with substantive claim updates
  const harvardHistory = await generateChangeDetailMetadata({
    params: Promise.resolve({ releaseId: "harvard-university" }),
  });
  assert.equal(harvardHistory.robots, undefined);

  // Substantive per-school revision event (MIT 2026-10-10 repair)
  const mitRepair = await generateSchoolChangeMetadata({
    params: Promise.resolve({
      releaseId: "mit-20261010",
      slug: "massachusetts-institute-of-technology",
    }),
  });
  assert.equal(mitRepair.robots, undefined);

  // Substantive release overview
  const releaseOverview = await generateChangeDetailMetadata({
    params: Promise.resolve({ releaseId: "public-release-20260924-002" }),
  });
  assert.equal(releaseOverview.robots, undefined);
});

test("changes sitemap excludes maintenance-only pages and retains substantive claim-change URLs", async () => {
  const entries = await buildSitemapSection("changes");
  const paths = new Set(entries.map((entry) => new URL(entry.url).pathname));

  // Maintenance-only V6 presentation release & per-school event are excluded from sitemap
  assert.equal(paths.has("/changes/qs51-70-v6-presentation-20261025"), false);
  assert.equal(paths.has("/changes/v6-qs101-120-presentation-20261028/brown-university"), false);

  // Substantive change pages stay in sitemap
  assert.equal(paths.has("/changes/harvard-university"), true);
  assert.equal(paths.has("/changes/mit-20261010/massachusetts-institute-of-technology"), true);
  assert.equal(paths.has("/changes/public-release-20260924-002"), true);
});
