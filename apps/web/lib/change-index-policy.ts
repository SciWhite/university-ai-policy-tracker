import { createHash } from "node:crypto";
import type { ChangeRecord } from "./change-records";
import { contentScoped, readContentJson } from "./content-runtime";

interface EmptyDiffScope { releases: Record<string, string[]>; fingerprints: Record<string, Record<string, string>>; protectedRevisionSchoolPairs: string[]; sitemapAliasTargets: Record<string, string> }
const scope = () => contentScoped("confirmed-empty-diff-scope", () => {
  const value = readContentJson<EmptyDiffScope>("data/confirmed-empty-diff-scope.json");
  return {
    approved: new Map(Object.entries(value.releases).map(([id, slugs]) => [id, new Set<string>(slugs)])),
    fingerprints: new Map(Object.entries(value.fingerprints).map(([id, rows]) => [id, new Map(Object.entries(rows))])),
    protectedPairs: new Set<string>(value.protectedRevisionSchoolPairs),
    sitemapAliases: new Map<string, string>(Object.entries(value.sitemapAliasTargets))
  };
});
const counters = ["added", "modified", "removed", "claimMetadataChanged", "evidenceChanged", "newlyExtractedClaims", "policyTextChanged", "sourceAdded", "sourceRemoved", "sourceSnapshotChanged", "sourceTextChanged", "trackerRemovedClaims"] as const;

export function isIndexPolicySitemapAlias(slug: string): boolean { return scope().sitemapAliases.has(slug); }

/** Legacy main has no v2 history loader. Its exact immutable leaf scope is bound to
 * the accepted 881-event projection in the release ledger. Stage 3 must recheck
 * those runtime hashes/route owners before packaging; no live history is replaced. */
export function frozenLegacyEventState(releaseId: string, slug: string): "none" | "present" | "unknown" {
  const { protectedPairs, fingerprints } = scope();
  if (protectedPairs.has(`${releaseId}/${slug}`)) return "present";
  return fingerprints.get(releaseId)?.has(slug) ? "none" : "unknown";
}

/** Narrow first batch; uncertainty preserves index behavior. Never used for school/overview routes. */
export function isConfirmedEmptyDiff(record: ChangeRecord & {publicationKind?: string}, input: {
  releaseId: string; locale: string; alias: boolean; eventState: "none" | "present" | "unknown";
}): boolean {
  const { approved, fingerprints, protectedPairs } = scope();
  if (input.locale !== "en" || input.alias || input.eventState !== "none" || isIndexPolicySitemapAlias(record.slug) ||
      protectedPairs.has(`${input.releaseId}/${record.slug}`) ||
      approved.get(input.releaseId)?.has(record.slug) !== true || record.releaseId !== input.releaseId ||
      !record.previousReleaseId || record.publicationKind === "scoped_record_correction" ||
      !Array.isArray(record.diffRows) || record.diffRows.length !== 0 ||
      !Array.isArray(record.diffLines) || record.diffLines.length !== 0 ||
      !counters.every(key => typeof record[key] === "number" && record[key] === 0)) return false;
  const shape = [record.releaseId, record.previousReleaseId, record.slug, ...counters.map(key => record[key]), record.diffRows.length, record.diffLines.length];
  return createHash("sha256").update(JSON.stringify(shape)).digest("hex") === fingerprints.get(input.releaseId)?.get(record.slug);
}
export function emptyDiffMetadata(canonical: string) {
  return { robots: { index: false, follow: true }, alternates: { canonical, languages: {} } };
}

/**
 * Change categories that represent tracker/page maintenance or source checks
 * without any substantive policy claim addition, correction, text change,
 * held decision, or historical claim diff.
 */
export const MAINTENANCE_ONLY_CHANGE_CATEGORIES: ReadonlySet<string> = new Set([
  "page_update",
  "record_maintenance",
  "source_update"
]);

export const THIN_CHANGE_ROBOTS = { index: false, follow: true } as const;

export function isMaintenanceOnlyChangeCategories(categories: readonly string[]): boolean {
  return categories.length > 0 && categories.every((category) => MAINTENANCE_ONLY_CHANGE_CATEGORIES.has(category));
}

export function isMaintenanceOnlyChangeItems(items: ReadonlyArray<{ category: string }>): boolean {
  return items.length > 0 && items.every((item) => MAINTENANCE_ONLY_CHANGE_CATEGORIES.has(item.category));
}

export function isMaintenanceOnlyChangeHistory(
  events: ReadonlyArray<{ items: ReadonlyArray<{ category: string }> }>
): boolean {
  return events.length === 0 || events.every((event) => isMaintenanceOnlyChangeItems(event.items));
}
