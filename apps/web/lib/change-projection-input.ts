import { assertChangeIdentity, CHANGE_RULES_VERSION, type ChangeProjectionInput } from "./change-events";
import type { HistoryFile, HistoryManifest } from "./public-change-history";
import { readVerifiedArtifact } from "./v6-artifact-store";

export const PROJECTION_SHARDS = "uapt-change-input-shards-v1";
const SCHOOL_LIMIT = 32 * 1024 * 1024;
type School = ChangeProjectionInput["schools"][string];
type Part = HistoryFile & { slug: string };
type Index = Pick<ChangeProjectionInput, "revision" | "basisSha256" | "rulesVersion"> & {
  schemaVersion: typeof PROJECTION_SHARDS;
  shards: Part[];
};
export type ProjectionRef = HistoryFile | Index;

function checkFile(ref: HistoryFile, limit: number) {
  if (!Number.isSafeInteger(ref.bytes) || ref.bytes <= 0 || ref.bytes > limit ||
      typeof ref.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(ref.sha256) || typeof ref.file !== "string") {
    throw Error("Invalid projection file hash or size");
  }
}

function checkPart(part: Part) {
  checkFile(part, SCHOOL_LIMIT);
  if (typeof part.slug !== "string" || part.file !== `objects/${part.sha256}.json`) {
    throw Error("Invalid projection shard reference");
  }
  assertChangeIdentity(part.slug);
}

// Keep the index inside the signed history manifest. The per-school object
// deliberately excludes release-wide identity, so unchanged schools share bytes.
export function writeProjectionInput(input: ChangeProjectionInput, put: (value: unknown) => HistoryFile): Index {
  if (input.schemaVersion !== "uapt-change-history-input-v2") throw Error("Unknown projection input");
  const shards = Object.entries(input.schools).map(([slug, school]) => {
    const part = { slug, ...put({ slug, school }) };
    checkPart(part);
    if (part.bytes > SCHOOL_LIMIT * 0.75) {
      console.warn(`Projection shard for ${slug} exceeds 75% of its limit (${part.bytes}/${SCHOOL_LIMIT} bytes)`);
    }
    return part;
  });
  const { revision, basisSha256, rulesVersion } = input;
  return { schemaVersion: PROJECTION_SHARDS, revision, basisSha256, rulesVersion, shards };
}

export function projectionFiles(manifest: HistoryManifest): HistoryFile[] {
  const ref = manifest.projectionInput;
  if (!ref) throw Error("Missing projection input");
  if (!("schemaVersion" in ref)) {
    if ("shards" in ref) throw Error("Missing projection shard schema");
    checkFile(ref, 128 * 1024 * 1024);
    return [ref];
  }
  if (ref.schemaVersion !== PROJECTION_SHARDS || "file" in ref || "sha256" in ref || "bytes" in ref ||
      !Array.isArray(ref.shards) || !/^[a-f0-9]{64}$/.test(ref.basisSha256) ||
      ref.revision !== manifest.revision || ref.basisSha256 !== manifest.basisSha256 ||
      ref.rulesVersion !== manifest.rulesVersion || ref.rulesVersion !== CHANGE_RULES_VERSION) {
    throw Error("Unknown projection format or identity mismatch");
  }
  const expected = new Set(Object.keys(manifest.eventHistories!));
  const files = new Set<string>();
  for (const part of ref.shards) {
    checkPart(part);
    if (!expected.delete(part.slug) || files.has(part.file)) throw Error("Duplicate or foreign projection shard");
    files.add(part.file);
  }
  if (expected.size || !files.size) throw Error("Missing projection shards");
  return ref.shards;
}

export function readProjectionInput(root: string, manifest: HistoryManifest): ChangeProjectionInput {
  projectionFiles(manifest);
  const ref = manifest.projectionInput!;
  if (!("schemaVersion" in ref)) {
    const input = readVerifiedArtifact<ChangeProjectionInput>(root, ref.file, ref.sha256, 128 * 1024 * 1024, ref.bytes, { fresh: true });
    if (input.schemaVersion !== "uapt-change-history-input-v2") throw Error("Unknown projection input");
    return input;
  }
  const schools = Object.fromEntries(ref.shards.map(part => {
    const { slug, school } = readVerifiedArtifact<{slug: string; school: School}>(
      root, part.file, part.sha256, SCHOOL_LIMIT, part.bytes, { fresh: true });
    if (slug !== part.slug || !Array.isArray(school?.currentClaimIds) || !Array.isArray(school.gaps) ||
        !Array.isArray(school.sources) || school.sources.some(source =>
      source.kind === "scoped" ? source.slug !== slug || source.current.entity.slug !== slug ||
        (source.before && source.before.entity.slug !== slug) :
        (source.kind !== "legacy" && source.kind !== "record_repair") || source.record.slug !== slug)) {
      throw Error("Foreign projection school");
    }
    return [slug, school];
  }));
  const { revision, basisSha256, rulesVersion } = ref;
  return { schemaVersion: "uapt-change-history-input-v2", revision, basisSha256, rulesVersion, schools };
}
