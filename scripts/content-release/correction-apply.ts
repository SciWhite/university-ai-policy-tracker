/**
 * Decisions file and record/page transforms for `content:correct`.
 * Generalized from the 2026-11-06 nine-school generator
 * (`reviewed-corrections.ts` on claude/content-9-schools-5fce2c) and the
 * per-correction scripts (`scripts/prepare-v6-audit-correction.py`,
 * `scripts/finalize-v6-audit-correction.ts`). Pure functions: no file I/O.
 */
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { OFFICIAL_SOURCE_RIGHTS_CAVEAT, policySnapshotDimensionStatusSchema, policySnapshotSchema, publicEntitySummarySchema, sourceLanguageSchema, universityToolRecordSchema, type UniversityToolRecord } from "@uapt/shared";
import { validatePolicySnapshotAgainstPublicData } from "../../apps/web/lib/policy-snapshots";
import { editorialContentHash } from "../../apps/web/lib/policy-v6-editorial-projection";
import { presentationEvidenceHash } from "../../apps/web/lib/policy-v6-presentation-evidence";
import type { StudentAction } from "../../apps/web/lib/policy-v6-student-actions";
import { toolPresentationHash } from "../../apps/web/lib/policy-v6-tool-presentation";
import { v6CompletenessContentHash } from "../../apps/web/lib/policy-v6-completeness";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;
export const jsha = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const clone = <T>(value: T): T => structuredClone(value);
function fail(message: string): never {
  throw new Error(message);
}
const RIGHTS = "Official university source retains its rights; tracker interpretations are separate from original English evidence.";
const SHA = /^[a-f0-9]{64}$/;
const isTrackerSourceUrl = (url: unknown) => typeof url === "string" && /^https?:\/\/(?:www\.)?eduaipolicy\.org(?:\/|$)/i.test(url);
const sourceKey = (url: string, hash: string) => url + "\u0000" + hash;

export interface Bilingual { en: string; zh: string }
export interface Capture {
  sourceUrl: string; finalUrl?: string; snapshotHash: string; retrievedAt: string;
  citationTitle: string; publisher: string; sourceType: string;
  sourceLanguage?: string;
  /** Raw capture provenance; one of packageId/verification is required. */
  packageId?: string; textSha256?: string; verification?: string;
}
export interface EvidenceDecision { capture?: string; sourceUrl?: string; snapshotHash?: string; quote: string; location: string; display?: string }
export interface ClaimDecision {
  action: "add" | "correct" | "amend";
  id: string;
  claimType?: string; claimText?: string; claimValue?: string; confidence?: number;
  evidence: EvidenceDecision[];
  /** correct: earlier evidence IDs to keep after the new evidence. */
  keepEvidenceIds?: string[];
  /** correct: keep every earlier quote as it is (some older evidence has no ID); new quotes, if any, follow them. */
  keepAllEvidence?: true;
  /** add: place after this Claim ID (default: end). */
  insertAfter?: string;
  /** amend: text appended to the claim; claimValue follows when it mirrored the text. */
  appendText?: string; claimValueMirrorsText?: boolean; claimValueAppend?: Record<string, string>;
  /** Topics that show this claim (shorthand for presentation.addTopicClaims). */
  topics?: string[];
}
export interface ToolDecision { match: string; set?: Record<string, unknown>; appendHowToObtain?: string; appendDescription?: string; evidence?: EvidenceDecision[]; replaceEvidence?: EvidenceDecision[] }
interface ToolAddition {
  record: Omit<UniversityToolRecord, "universitySlug" | "universityName" | "reviewState" | "evidence">;
  evidence: EvidenceDecision[];
}
const toolAdditionRecordSchema = universityToolRecordSchema.omit({
  universitySlug: true, universityName: true, reviewState: true, evidence: true,
}).strict();
interface StudentGuideActionCorrection {
  side: "do" | "dont";
  before: string;
  action: StudentAction;
}
export interface PresentationDecision {
  /** Restore legacy guide rows and their bound evidence groups without touching the public record. */
  guideRowScopes?: Record<string, Bilingual & { before: string }>;
  entitySummary?: Bilingual;
  studentGuideScope?: Bilingual;
  studentGuideActions?: StudentGuideActionCorrection[];
  topicSummaries?: Record<string, Bilingual>;
  topicScopes?: Record<string, Bilingual>;
  /** Scope note (English) of a topic's evidence groups and of the student-guide rows that quote them. */
  evidenceScopes?: Record<string, string>;
  statusOverrides?: Record<string, Bilingual & { status: string }>;
  /** `null` removes the scope note of that claim. */
  claimScopes?: Record<string, string | null>;
  addTopicClaims?: Record<string, string[]>;
  replacePresentationEvidence?: Json[];
  /** Superseded presentation-only evidence groups by topic. Canonical claims are retained. */
  removePresentationGroups?: Record<string, string[]>;
  /** Detach a canonical claim from a topic while retaining the claim and its evidence. */
  removeTopicClaims?: Record<string, string[]>;
  presentationTitles?: Record<string, string>;
  /** Replace a gap sentence by its exact text; `null` removes it. */
  gaps?: Record<string, string | null>;
  addGaps?: string[];
  dispositionReasons?: Record<string, string>;
  /** Claim presentation decisions. A mode change on an existing claim requires a claim correction. */
  dispositions?: Record<string, { mode: "scoped_reference" | "historical_only" | "excluded_pending_review"; scope: string; reason: string }>;
  /** Build a complete bilingual view from the accepted compact projection (schools on frozen legacy inputs). */
  convertToView?: "compactProjection";
  heroTitleZh?: string;
  /** Page evidence re-extracted from the SAME snapshot (unchanged URL and raw hash) by a fixed text extractor.
   *  `to` may differ from `from` only where a Cloudflare "[email protected]" stand-in became the address it encoded
   *  (capture.py, 2026-11-26). Every page string equal to `from` in an evidence entry of that URL + hash changes,
   *  in every locale (school topics, view student-action rows and tool cards). */
  reextractedEvidence?: ReextractedEvidence[];
  /** Page tool cards by directory name: the card's own wording and its Chinese copy. A changed tool whose card has a
   *  Chinese copy must bring the new copy, or /zh would keep showing the superseded text. */
  toolCards?: Record<string, ToolCardDecision>;
}
type ToolCardText = { description: string; howToObtain: string; costToUser: string };
export interface ToolCardDecision {
  set?: Partial<ToolCardText> & { availability?: string; endorsementType?: string };
  /** Evidence of the finished card; without it the card keeps what the tool record gave it. */
  evidence?: EvidenceDecision[];
  keepParentEvidence?: true;
  zh?: ToolCardText;
}
interface SourceAttributionIdentity { id: string; sourceUrl: string; snapshotHash: string }
interface SourceRelocation { sourceId: string; sourceUrl: string; capture: string }
interface SupersededSource extends SourceAttributionIdentity { replacementCaptures: string[] }
export interface SchoolDecision {
  claims: ClaimDecision[];
  /** First claims of a record that has none: its own text and confidence, which described the empty record. */
  emptyRecord?: { summary: string; entitySummary: string; confidence: number };
  tools?: ToolDecision[];
  addTools?: ToolAddition[];
  /** The existing strong snapshot to mark for renewed review when this correction changes its basis. */
  invalidateSnapshotBasis?: string;
  /** Remove a duplicate active tool row when its retained row is corrected in the same revision. */
  retireToolDuplicates?: { duplicate: string; retain: string }[];
  /** Comparison-table summary (English) by dimension. Required for every dimension that cites a corrected claim;
   *  repeat the text to confirm that it still holds. */
  analysisSummaries?: Record<string, string>;
  presentation?: PresentationDecision;
  /** Misfiled tracker links that do not source a claim. Their prior revision remains in history. */
  removeTrackerSourceAttributions?: SourceAttributionIdentity[];
  /** A new official URL serving the exact bytes of an existing citation. */
  relocateSources?: SourceRelocation[];
  /** A previous official document whose active claims now cite verified successors. */
  retireSupersededSources?: SupersededSource[];
}
export interface ReextractedEvidence { capture: string; from: string; to: string }
export interface CorrectionDecisions {
  schemaVersion: "uapt-content-correction-v1";
  /** New V6 revision id. */
  revision: string;
  /** Defaults to build time; a future date is refused. */
  publishedAt?: string;
  /** Who prepared the decisions; the reviewer in finalize must be someone else. */
  author: string;
  changeSummary: Bilingual;
  approval: { publication: string; review?: { document: string; sha256: string } };
  captures: Record<string, Capture>;
  schools: Record<string, SchoolDecision>;
  lintAcknowledgements?: { code: string; slug: string; target: string; reason: string }[];
}

/** Structural checks before anything is built; returns every problem found. */
export function checkDecisions(value: Json): string[] {
  const problems: string[] = [];
  const need = (ok: unknown, message: string) => { if (!ok) problems.push(message); };
  need(value?.schemaVersion === "uapt-content-correction-v1", "schemaVersion must be uapt-content-correction-v1");
  need(typeof value?.revision === "string" && /^v6-[a-z0-9-]{3,80}$/.test(value.revision), "revision must match v6-[a-z0-9-]+");
  need(typeof value?.author === "string" && value.author.trim(), "author is required");
  need(value?.changeSummary?.en?.trim() && value?.changeSummary?.zh?.trim(), "changeSummary needs en and zh");
  need(typeof value?.approval?.publication === "string" && value.approval.publication.trim().length >= 10, "approval.publication must record who approved publication");
  need(value?.publishedAt === undefined || Number.isFinite(Date.parse(value.publishedAt)), "publishedAt must be an ISO date when given");
  const captures = value?.captures ?? {};
  for (const [key, cap] of Object.entries(captures) as [string, Json][]) {
    need(/^https?:\/\//.test(cap?.sourceUrl ?? ""), `capture ${key}: sourceUrl must be http(s)`);
    need(SHA.test(cap?.snapshotHash ?? ""), `capture ${key}: snapshotHash must be 64-hex`);
    need(Number.isFinite(Date.parse(cap?.retrievedAt)), `capture ${key}: retrievedAt must be an ISO date`);
    need(cap?.citationTitle && cap?.publisher && cap?.sourceType, `capture ${key}: citationTitle, publisher and sourceType are required`);
    need(sourceLanguageSchema.optional().safeParse(cap?.sourceLanguage).success, `capture ${key}: sourceLanguage must be a language tag`);
    need(cap?.packageId || cap?.verification, `capture ${key}: packageId or verification (raw capture provenance) is required`);
    need(cap?.textSha256 === undefined || SHA.test(cap.textSha256), `capture ${key}: textSha256 must be 64-hex`);
  }
  const schools = value?.schools ?? {};
  need(Object.keys(schools).length > 0, "schools must name at least one school");
  for (const [slug, school] of Object.entries(schools) as [string, Json][]) {
    need(Array.isArray(school?.claims), `${slug}: claims must be a list`);
    const scopes = school?.presentation?.guideRowScopes;
    if (scopes !== undefined) {
      need(scopes && typeof scopes === "object" && !Array.isArray(scopes) && Object.keys(scopes).length > 0 &&
        school.claims?.length === 0 && Object.keys(school).length === 2 && Object.keys(school.presentation).length === 1,
        `${slug}: guideRowScopes must be a nonempty, standalone presentation correction`);
      for (const [id, row] of Object.entries(scopes ?? {}) as [string, Json][]) {
        need(typeof row?.before === "string" && row.before.trim() && typeof row.en === "string" && row.en.trim() &&
          row.en !== row.before && typeof row.zh === "string" && /[㐀-鿿]/.test(row.zh),
          `${slug}/${id}: guideRowScopes requires the previous scope and a new bilingual scope`);
      }
    }
    need(school?.invalidateSnapshotBasis === undefined ||
      (typeof school.invalidateSnapshotBasis === "string" && SHA.test(school.invalidateSnapshotBasis)),
    `${slug}: snapshot invalidation requires the previous basis fingerprint`);
    const sourceRemovals = school?.removeTrackerSourceAttributions ?? [];
    need(Array.isArray(sourceRemovals) && sourceRemovals.every(row =>
      typeof row?.id === "string" && row.id.trim() && isTrackerSourceUrl(row.sourceUrl) && SHA.test(row.snapshotHash)) &&
      new Set(sourceRemovals.map(row => row.id)).size === sourceRemovals.length,
    `${slug}: tracker attributions require unique IDs, tracker URLs and exact snapshot hashes`);
    const relocations = school?.relocateSources ?? [];
    need(Array.isArray(relocations) && relocations.every(row => {
      const capture = captures[row?.capture];
      return typeof row?.sourceId === "string" && row.sourceId.trim() && /^https?:\/\//.test(row.sourceUrl) &&
        /^https:\/\//.test(capture?.sourceUrl ?? "") && row.sourceUrl !== capture?.sourceUrl &&
        !isTrackerSourceUrl(row.sourceUrl) && !isTrackerSourceUrl(capture?.sourceUrl) && SHA.test(capture?.textSha256 ?? "");
    }) && new Set(relocations.map(row => row.sourceId)).size === relocations.length,
    `${slug}: source relocations require unique source IDs and distinct official URLs with a verified capture`);
    const retired = school?.retireSupersededSources ?? [];
    need(Array.isArray(retired) && retired.every(row =>
      typeof row?.id === "string" && row.id.trim() && /^https?:\/\//.test(row.sourceUrl) && !isTrackerSourceUrl(row.sourceUrl) &&
      SHA.test(row.snapshotHash) && Array.isArray(row.replacementCaptures) && row.replacementCaptures.length > 0 &&
      new Set(row.replacementCaptures).size === row.replacementCaptures.length && row.replacementCaptures.every((key: string) => {
        const capture = captures[key];
        return /^https:\/\//.test(capture?.sourceUrl ?? "") && capture?.sourceUrl !== row.sourceUrl &&
          !isTrackerSourceUrl(capture?.sourceUrl) && SHA.test(capture?.textSha256 ?? "");
      })) && new Set(retired.map(row => row.id)).size === retired.length,
    `${slug}: superseded sources require unique IDs, original snapshot hashes and verified successor captures`);
    const ids = new Set<string>();
    for (const claim of school?.claims ?? []) {
      const where = `${slug}/${claim?.id}`;
      need(typeof claim?.id === "string" && claim.id.trim(), `${slug}: every claim decision needs an id`);
      need(!ids.has(claim?.id), `${where}: decided twice`); ids.add(claim?.id);
      need(["add", "correct", "amend"].includes(claim?.action), `${where}: action must be add, correct or amend`);
      if (claim?.action !== "amend") need(claim?.claimType && claim?.claimText?.trim() && typeof claim?.confidence === "number", `${where}: claimType, claimText and confidence are required`);
      else need(claim?.appendText?.trim(), `${where}: amend needs appendText`);
      // A wording-only correction may keep its quotes (keepEvidenceIds) without adding new ones.
      need(Array.isArray(claim?.evidence) && (claim.evidence.length > 0 || (claim?.action === "correct" && claim?.keepAllEvidence === true)), `${where}: evidence quotes are required`);
      need(claim?.keepAllEvidence === undefined || (claim.action === "correct" && claim.keepAllEvidence === true && !claim.keepEvidenceIds), `${where}: keepAllEvidence is for a correction without keepEvidenceIds`);
      for (const evidence of claim?.evidence ?? []) problems.push(...evidenceProblems(evidence, captures, where));
    }
    for (const tool of school?.tools ?? []) for (const evidence of [...(tool?.evidence ?? []), ...(tool?.replaceEvidence ?? [])]) problems.push(...evidenceProblems(evidence, captures, `${slug}/tool ${tool?.match}`));
    const additions = school?.addTools ?? [];
    need(Array.isArray(additions), `${slug}: tool additions must be a list`);
    for (const addition of Array.isArray(additions) ? additions : []) {
      const where = `${slug}/new tool ${addition?.record?.rawToolName ?? ""}`;
      need(toolAdditionRecordSchema.safeParse(addition?.record).success, `${where}: tool record is invalid`);
      need(Array.isArray(addition?.evidence) && addition.evidence.length > 0, `${where}: evidence quotes are required`);
      for (const evidence of Array.isArray(addition?.evidence) ? addition.evidence : []) {
        problems.push(...evidenceProblems(evidence, captures, where));
      }
    }
    const duplicates = school?.retireToolDuplicates ?? [];
    need(Array.isArray(duplicates) && duplicates.every(row =>
      typeof row?.duplicate === "string" && row.duplicate.trim() && typeof row.retain === "string" && row.retain.trim() &&
      row.duplicate !== row.retain && !duplicates.some(other => other?.duplicate === row.retain) &&
      (school?.tools ?? []).some((tool: ToolDecision) => tool.match === row.retain && tool.replaceEvidence?.length) &&
      !(school?.tools ?? []).some((tool: ToolDecision) => tool.match === row.duplicate)
    ) && new Set(duplicates.map(row => row.duplicate)).size === duplicates.length,
    `${slug}: duplicate tool retirement requires distinct rows and verified replacement evidence for the retained tool`);
    const guideActions = school?.presentation?.studentGuideActions;
    if (guideActions !== undefined) {
      need(Array.isArray(guideActions), `${slug}: studentGuideActions must be a list`);
      const bindings = new Set<string>();
      for (const correction of Array.isArray(guideActions) ? guideActions : []) {
        const binding = JSON.stringify([correction?.side, correction?.before]);
        const where = `${slug}/studentGuideActions`;
        need(correction?.side === "do" || correction?.side === "dont", `${where}: side must be do or dont`);
        need(typeof correction?.before === "string" && correction.before.trim(), `${where}: original English action is required`);
        need(!bindings.has(binding), `${where}: action decided twice`);
        bindings.add(binding);
        const action = correction?.action;
        need(typeof action?.en === "string" && action.en.trim() && typeof action?.zh === "string" && action.zh.trim(),
          `${where}: replacement needs en and zh`);
        need(["requirement", "source_guidance", "site_advice"].includes(action?.kind), `${where}: invalid action kind`);
        need(Array.isArray(action?.claimIds) && action.claimIds.length > 0 &&
          action.claimIds.every((id: unknown) => typeof id === "string" && id.trim()) &&
          new Set(action.claimIds).size === action.claimIds.length, `${where}: unique evidence claim IDs are required`);
      }
    }
    for (const field of ["removePresentationGroups", "removeTopicClaims"] as const) {
      for (const [key, ids] of Object.entries(school?.presentation?.[field] ?? {})) {
        need(Array.isArray(ids) && ids.length > 0 && ids.every(id => typeof id === "string" && id.trim()) &&
          new Set(ids).size === ids.length, `${slug}/${field}/${key}: unique IDs are required`);
      }
    }
    for (const [key, status] of Object.entries(school?.presentation?.statusOverrides ?? {}) as [string, Json][]) {
      const where = `${slug}/statusOverrides/${key}`;
      need(policySnapshotDimensionStatusSchema.safeParse(status?.status).success, `${where}: unsupported V6 status`);
      need(typeof status?.en === "string" && status.en.trim() && typeof status?.zh === "string" && status.zh.trim(), `${where}: en and zh labels are required`);
    }
    for (const [id, disposition] of Object.entries(school?.presentation?.dispositions ?? {}) as [string, Json][]) {
      const where = `${slug}/dispositions/${id}`;
      need(["scoped_reference", "historical_only", "excluded_pending_review"].includes(disposition?.mode), `${where}: invalid disposition mode`);
      need(typeof disposition?.scope === "string" && disposition.scope.trim() &&
        typeof disposition?.reason === "string" && disposition.reason.trim(), `${where}: scope and reason are required`);
      }
    for (const [name, card] of Object.entries(school?.presentation?.toolCards ?? {}) as [string, Json][]) {
      const where = `${slug}/toolCards/${name}`;
      need(card?.set || card?.evidence || card?.zh || card?.keepParentEvidence, `${where}: nothing to change`);
      for (const [field, text] of Object.entries(card?.set ?? {})) {
        need(["description", "howToObtain", "costToUser", "availability", "endorsementType"].includes(field) &&
          typeof text === "string" && text.trim(), `${where}: invalid card field ${field}`);
      }
      need(card?.keepParentEvidence === undefined || card.keepParentEvidence === true, `${where}: keepParentEvidence is true or absent`);
      if (card?.zh) for (const field of ["description", "howToObtain", "costToUser"]) {
        need(/[\u3400-\u9fff]/.test(card.zh[field] ?? ""), `${where}: zh.${field} must be Chinese text`);
      }
      for (const evidence of card?.evidence ?? []) problems.push(...evidenceProblems(evidence, captures, where));
    }
    for (const item of school?.presentation?.reextractedEvidence ?? []) {
      const where = `${slug}/reextractedEvidence ${item?.capture}`;
      need(captures[item?.capture], `${where}: unknown capture`);
      need(SHA.test(captures[item?.capture]?.textSha256 ?? ""), `${where}: the capture must record textSha256 of the re-extracted text`);
      need(typeof item?.from === "string" && typeof item?.to === "string" && item.from !== item.to, `${where}: from and to must be different strings`);
      if (typeof item?.from === "string" && typeof item?.to === "string") need(onlyDecodedEmails(item.from, item.to), `${where}: to may differ from from only by decoded email addresses`);
    }
  }
  for (const ack of value?.lintAcknowledgements ?? []) need(ack?.code && ack?.slug && ack?.target && ack?.reason?.trim()?.length >= 10, "lint acknowledgements need code, slug, target and a reason");
  return problems;
}

const CF_EMAIL_PLACEHOLDER = /\[email(?:\s|\u00a0|&#160;|&nbsp;)+protected\]/g;

/** True when `to` is `from` with each Cloudflare placeholder replaced by an email address, and nothing else changed. */
export function onlyDecodedEmails(from: string, to: string): boolean {
  const placeholders = from.match(CF_EMAIL_PLACEHOLDER)?.length ?? 0;
  if (!placeholders || CF_EMAIL_PLACEHOLDER.test(to)) return false;
  CF_EMAIL_PLACEHOLDER.lastIndex = 0;
  const parts = from.split(CF_EMAIL_PLACEHOLDER);
  const pattern = new RegExp("^" + parts.map(part => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("([\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+)") + "$");
  return pattern.test(to);
}

/** Apply re-extracted evidence to one locale's school page and view; returns the number of strings changed. */
export function applyReextractedEvidence(items: ReextractedEvidence[], captures: Record<string, Capture>, roots: Json[]): number[] {
  return items.map(item => {
    const capture = captures[item.capture] ?? fail(`unknown capture ${item.capture}`);
    let count = 0;
    const visit = (node: Json) => {
      if (Array.isArray(node)) { node.forEach(visit); return; }
      if (!node || typeof node !== "object") return;
      const url = node.url ?? node.sourceUrl, hash = node.hash ?? node.snapshotHash ?? node.sourceSnapshotHash;
      if (url === capture.sourceUrl && hash === capture.snapshotHash) {
        for (const key of ["quote", "evidenceSnippet"]) if (node[key] === item.from) { node[key] = item.to; count++; }
      }
      for (const value of Object.values(node)) if (value && typeof value === "object") visit(value);
    };
    roots.forEach(visit);
    return count;
  });
}

function evidenceProblems(evidence: Json, captures: Record<string, Capture>, where: string): string[] {
  const problems: string[] = [];
  if (!evidence?.quote?.trim()) problems.push(`${where}: evidence quote is empty`);
  if (!evidence?.location?.trim()) problems.push(`${where}: evidence location is required`);
  try { captureFor(evidence, captures); } catch (error) { problems.push(`${where}: ${(error as Error).message}`); }
  return problems;
}

/** The capture an evidence decision cites: by key, or by exact URL + snapshot hash. */
export function captureFor(evidence: EvidenceDecision, captures: Record<string, Capture>): { key: string; capture: Capture } {
  if (evidence.capture) {
    const capture = captures[evidence.capture] ?? fail(`unknown capture ${evidence.capture}`);
    if ((evidence.sourceUrl && evidence.sourceUrl !== capture.sourceUrl) || (evidence.snapshotHash && evidence.snapshotHash !== capture.snapshotHash)) fail(`evidence URL/hash differ from capture ${evidence.capture}`);
    return { key: evidence.capture, capture };
  }
  const found = Object.entries(captures).find(([, capture]) => capture.sourceUrl === evidence.sourceUrl && capture.snapshotHash === evidence.snapshotHash);
  if (!found) fail(`no capture declared for ${evidence.sourceUrl} @ ${evidence.snapshotHash}`);
  return { key: found![0], capture: found![1] };
}

/** publishedAt: build time unless given; never in the future, never before the parent revision. */
export function resolvePublishedAt(declared: string | undefined, now: Date, parentPublishedAt?: string): string {
  const value = declared ?? now.toISOString();
  const at = Date.parse(value);
  if (!Number.isFinite(at)) fail(`publishedAt is not a date: ${value}`);
  if (at > now.getTime()) fail(`publishedAt ${value} is in the future (build time ${now.toISOString()}); pages would show an unpublished date and the history order breaks`);
  if (parentPublishedAt && Number.isFinite(Date.parse(parentPublishedAt)) && at < Date.parse(parentPublishedAt)) fail(`publishedAt ${value} is before the parent revision (${parentPublishedAt})`);
  return new Date(at).toISOString();
}

/**
 * The previous revision a school's change event and /changes/<revision> diff
 * read. It must be a V6 records revision that holds this school's exact
 * parent summary; a dataset release id or a records-only candidate breaks the
 * production diff (CMU and Edinburgh, 2026-11-06).
 */
export function resolvePreviousRevision(slug: string, candidates: (string | undefined)[], parentRecordSha256: string, summaryAt: (revision: string, slug: string) => Json | undefined): string {
  const tried: string[] = [];
  for (const revision of candidates) {
    if (!revision || tried.includes(revision)) continue;
    tried.push(revision);
    const summary = summaryAt(revision, slug);
    if (summary && jsha(summary) === parentRecordSha256) return revision;
  }
  return fail(`${slug}: no readable V6 revision holds the parent record (tried ${tried.join(", ") || "none"})`);
}

/* ------------------------------------------------------------------ records */

function attributionFor(key: string, cap: Capture) {
  const sourceRights = cap.sourceLanguage && !/^en(?:-|$)/.test(cap.sourceLanguage) ? OFFICIAL_SOURCE_RIGHTS_CAVEAT : RIGHTS;
  return { id: `src-${key}-${cap.snapshotHash.slice(0, 12)}`, sourceUrl: cap.sourceUrl, ...(cap.finalUrl ? { finalUrl: cap.finalUrl } : {}), citationTitle: cap.citationTitle, publisher: cap.publisher,
    retrievedAt: cap.retrievedAt, trackerCheckedAt: cap.retrievedAt, snapshotHash: cap.snapshotHash, sourceType: cap.sourceType, official: true, sourceRights };
}
function evidenceFor(decisions: CorrectionDecisions, claimId: string, evidence: EvidenceDecision, id: string) {
  const { key, capture } = captureFor(evidence, decisions.captures);
  return { id, sourceUrl: capture.sourceUrl, sourceLanguage: capture.sourceLanguage ?? "en", sourceSnapshotHash: capture.snapshotHash, evidenceSnippet: evidence.quote,
    ...(evidence.display ? { evidenceSnippetDisplay: evidence.display } : {}), snippetLocation: evidence.location, retrievedAt: capture.retrievedAt, attribution: attributionFor(key, capture) };
}
function orderedClaim(claim: Json) {
  const keys = ["id", "entitySlug", "entityType", "claimType", "claimText", "claimValue", "confidence", "reviewState", "lastCheckedAt", "lastChangedAt", "evidence"];
  return Object.fromEntries([...keys.filter(k => claim[k] !== undefined).map(k => [k, claim[k]]), ...Object.keys(claim).filter(k => !keys.includes(k)).map(k => [k, claim[k]])]);
}
/** Checked dates are the capture times of the cited evidence, never the publication or review date. */
const newestRetrieved = (evidence: Json[]) => evidence.map(item => item.retrievedAt).filter(Boolean).sort((a: string, b: string) => Date.parse(a) - Date.parse(b)).at(-1);
const later = (a: string | undefined, b: string | undefined) => !a ? b : !b ? a : Date.parse(b) > Date.parse(a) ? b : a;

export function applyClaims(decisions: CorrectionDecisions, slug: string, summary: Json, publishedAt: string) {
  const school = decisions.schools[slug], added: string[] = [], updated: string[] = [];
  const claims = summary.claims as Json[];
  const retired = school.retireSupersededSources ?? [];
  const formerClaims = new Map(retired.map(row => [row.id, claims.filter(claim =>
    claim.evidence.some((evidence: Json) => evidence.sourceUrl === row.sourceUrl && evidence.sourceSnapshotHash === row.snapshotHash)
  ).map(claim => claim.id)]));
  const claimsBefore = claims.length, sourcesBefore = summary.officialSources.length;
  const tag = publishedAt.slice(0, 10).replaceAll("-", "");
  const freshEvidence = (claimId: string, list: EvidenceDecision[], taken: Set<string>) => list.map((item, index) => {
    let id = `ev-${claimId}-${tag}-${index + 1}`;
    for (let n = 2; taken.has(id); n++) id = `ev-${claimId}-${tag}-${index + 1}-${n}`;
    taken.add(id);
    return evidenceFor(decisions, claimId, item, id);
  });
  for (const decision of school.claims) {
    const at = claims.findIndex(claim => claim.id === decision.id);
    if (decision.action === "add") {
      if (at >= 0) fail(`Added Claim ID already exists: ${slug}/${decision.id}`);
      const evidence = freshEvidence(decision.id, decision.evidence, new Set());
      const claim = orderedClaim({ id: decision.id, entitySlug: slug, entityType: "university", claimType: decision.claimType, claimText: decision.claimText, claimValue: decision.claimValue,
        confidence: decision.confidence, reviewState: "agent_reviewed", lastCheckedAt: newestRetrieved(evidence), lastChangedAt: publishedAt, evidence });
      const after = decision.insertAfter ? claims.findIndex(item => item.id === decision.insertAfter) : -1;
      if (decision.insertAfter && after < 0) fail(`insertAfter ${decision.insertAfter} is not a claim of ${slug}`);
      claims.splice(after >= 0 ? after + 1 : claims.length, 0, claim);
      added.push(decision.id);
      continue;
    }
    if (at < 0) fail(`Corrected Claim ID missing: ${slug}/${decision.id}`);
    const old = claims[at], next: Json = clone(old);
    const fresh = freshEvidence(decision.id, decision.evidence, new Set(old.evidence.map((item: Json) => item.id)));
    if (decision.action === "amend") {
      next.claimText = old.claimText + decision.appendText;
      if (decision.claimValueMirrorsText) next.claimValue = next.claimText;
      if (decision.claimValueAppend) { const value = JSON.parse(old.claimValue); for (const [k, s] of Object.entries(decision.claimValueAppend)) value[k] = (value[k] ?? "") + s; next.claimValue = JSON.stringify(value); }
      next.evidence = [...old.evidence, ...fresh];
    } else {
      next.claimType = decision.claimType; next.claimText = decision.claimText; next.confidence = decision.confidence;
      if (decision.claimValue !== undefined) next.claimValue = decision.claimValue;
      const keep = decision.keepEvidenceIds ?? [];
      const missing = keep.filter(id => !old.evidence.some((item: Json) => item.id === id));
      if (missing.length) fail(`Kept evidence missing for ${slug}/${decision.id}: ${missing.join(", ")}`);
      next.evidence = decision.keepAllEvidence ? [...clone(old.evidence), ...fresh] : [...fresh, ...old.evidence.filter((item: Json) => keep.includes(item.id))];
    }
    next.reviewState = "agent_reviewed"; next.lastCheckedAt = newestRetrieved(next.evidence) ?? old.lastCheckedAt; next.lastChangedAt = publishedAt; // older evidence can lack retrievedAt
    claims[at] = orderedClaim(next);
    updated.push(decision.id);
  }
  // Attributions for the new captures; earlier attributions remain as historical context.
  const used = new Set<string>();
  for (const decision of school.claims) for (const item of decision.evidence) used.add(captureFor(item, decisions.captures).key);
  for (const key of used) {
    const attribution = attributionFor(key, decisions.captures[key]);
    if (!summary.officialSources.some((source: Json) => source.id === attribution.id)) summary.officialSources.push(attribution);
  }
  const removedSources = new Set<string>();
  for (const row of school.removeTrackerSourceAttributions ?? []) {
    const matching = summary.officialSources.filter((source: Json) => source.id === row.id);
    const current = matching[0];
    if (matching.length !== 1 || current.sourceUrl !== row.sourceUrl || current.snapshotHash !== row.snapshotHash || !isTrackerSourceUrl(row.sourceUrl)) {
      fail(`Tracker attribution does not match the selected record: ${slug}/${row.id}`);
    }
    if (claims.some(claim => claim.evidence.some((evidence: Json) => evidence.sourceUrl === row.sourceUrl || evidence.attribution?.sourceUrl === row.sourceUrl))) {
      fail(`Tracker attribution still supports a claim: ${slug}/${row.id}`);
    }
    removedSources.add(row.id);
  }
  for (const row of retired) {
    const matches = summary.officialSources.filter((source: Json) => source.id === row.id);
    const source = matches[0];
    if (matches.length !== 1 || !source.official || source.sourceUrl !== row.sourceUrl || source.snapshotHash !== row.snapshotHash) {
      fail(`Superseded attribution does not match the original official source: ${slug}/${row.id}`);
    }
    const replacementKeys = new Set(row.replacementCaptures.map(key => {
      if (!used.has(key)) fail(`Successor capture is not cited by an active claim: ${slug}/${key}`);
      const { sourceUrl, snapshotHash } = decisions.captures[key];
      return sourceKey(sourceUrl, snapshotHash);
    }));
    if (claims.some(claim => claim.evidence.some((evidence: Json) =>
      evidence.sourceUrl === row.sourceUrl || evidence.attribution?.sourceUrl === row.sourceUrl
    ))) fail(`Superseded source still supports an active claim: ${slug}/${row.id}`);
    for (const id of formerClaims.get(row.id)!) {
      const claim = claims.find(item => item.id === id);
      if (!claim?.evidence.some((evidence: Json) => replacementKeys.has(sourceKey(evidence.sourceUrl, evidence.sourceSnapshotHash)))) {
        fail(`Claim has no verified successor citation: ${slug}/${id}`);
      }
    }
    removedSources.add(row.id);
  }
  if (removedSources.size) summary.officialSources = summary.officialSources.filter((source: Json) => !removedSources.has(source.id));
  // Counts in the record's own prose follow the new sets.
  const recount = (text: string) => text
    .replace(new RegExp(`\\b${claimsBefore} (source-backed AI policy claim records|reviewed current record claims|reviewed current claims|current source-backed claims)\\b`), `${claims.length} $1`)
    .replace(new RegExp(`\\b${sourcesBefore} (official source attributions)\\b`), `${summary.officialSources.length} $1`);
  if (summary.entity.summary) summary.entity.summary = recount(summary.entity.summary);
  summary.summary = recount(summary.summary);
  if (school.emptyRecord) {
    if (claimsBefore || !added.length) fail(`emptyRecord is only for the first claims of a record without claims: ${slug}`);
    summary.summary = school.emptyRecord.summary;
    summary.entity.summary = school.emptyRecord.entitySummary;
    summary.confidence = school.emptyRecord.confidence;
    summary.reviewState = "agent_reviewed";
  }
  summary.lastChangedAt = publishedAt;
  summary.lastCheckedAt = later(summary.lastCheckedAt, newestRetrieved([...used].map(key => decisions.captures[key])));
  // A record is never checked before the evidence its corrected claims keep (wording-only corrections add no capture).
  for (const id of updated) summary.lastCheckedAt = later(summary.lastCheckedAt, claims.find(item => item.id === id)?.lastCheckedAt);
  return { added, updated };
}

export function relocateRecordSources(decisions: CorrectionDecisions, slug: string, summary: Json) {
  const urls = new Map<string, string>();
  const claimIds = new Set<string>();
  for (const move of decisions.schools[slug].relocateSources ?? []) {
    const { sourceUrl, finalUrl = sourceUrl, snapshotHash } = decisions.captures[move.capture];
    const matches = summary.officialSources.filter((source: Json) => source.id === move.sourceId);
    const source = matches[0];
    if (matches.length !== 1 || !source.official || source.sourceUrl !== move.sourceUrl || source.snapshotHash !== snapshotHash ||
        summary.officialSources.some((entry: Json) => entry.sourceUrl === sourceUrl && entry.snapshotHash === snapshotHash)) {
      fail(`Relocation does not match a unique official source version: ${slug}/${move.sourceId}`);
    }
    urls.set(sourceKey(move.sourceUrl, snapshotHash), sourceUrl);
    summary.officialSources[summary.officialSources.indexOf(source)] = { ...source, sourceUrl, finalUrl };
    for (const claim of summary.claims) {
      for (const evidence of claim.evidence) {
        if (evidence.sourceUrl !== move.sourceUrl || evidence.sourceSnapshotHash !== snapshotHash) continue;
        if (evidence.attribution.sourceUrl !== move.sourceUrl || evidence.attribution.snapshotHash !== snapshotHash) {
          fail(`Relocation does not match claim attribution: ${slug}/${claim.id}`);
        }
        evidence.sourceUrl = sourceUrl;
        evidence.attribution = { ...evidence.attribution, sourceUrl, finalUrl };
        claimIds.add(claim.id);
      }
    }
  }
  return { urls, claimIds };
}

export function applyTools(decisions: CorrectionDecisions, slug: string, tools: Json[], universityName?: string) {
  const renamed: Record<string, string> = {};
  const evidence = (item: EvidenceDecision) => {
    const { capture } = captureFor(item, decisions.captures);
    return { sourceUrl: capture.sourceUrl, evidenceSnippet: item.quote, snapshotHash: capture.snapshotHash, reviewState: "agent_reviewed" };
  };
  for (const { duplicate, retain } of decisions.schools[slug].retireToolDuplicates ?? []) {
    const matches = tools.filter(tool => tool.rawToolName === duplicate);
    const retained = tools.filter(tool => tool.rawToolName === retain);
    if (matches.length !== 1 || retained.length !== 1 || duplicate === retain || matches[0].tool !== retained[0].tool) {
      fail(`Duplicate tool rows must share a canonical tool: ${slug}/${duplicate}`);
    }
    tools.splice(tools.indexOf(matches[0]), 1);
  }
  for (const decision of decisions.schools[slug].tools ?? []) {
    const tool = tools.find(item => item.rawToolName === decision.match) ?? fail(`Tool ${decision.match} missing for ${slug}`);
    if (decision.set) Object.assign(tool, decision.set);
    if (decision.appendHowToObtain) tool.howToObtain += decision.appendHowToObtain;
    if (decision.appendDescription) tool.description += decision.appendDescription;
    if (decision.replaceEvidence) tool.evidence = decision.replaceEvidence.map(evidence);
    if (decision.evidence) tool.evidence = [...tool.evidence, ...decision.evidence.map(evidence)];
    if (typeof decision.set?.rawToolName === "string") renamed[decision.match] = decision.set.rawToolName;
  }
  for (const addition of decisions.schools[slug].addTools ?? []) {
    if (tools.some(tool => tool.rawToolName === addition.record.rawToolName)) {
      fail(`Tool already exists: ${slug}/${addition.record.rawToolName}`);
    }
    tools.push(universityToolRecordSchema.parse({
      ...addition.record,
      universitySlug: slug,
      universityName,
      reviewState: "agent_reviewed",
      evidence: addition.evidence.map(evidence),
    }));
  }
  return renamed;
}

/* -------------------------------------------------------------------- pages */

const PRESENTATION_FIELDS: Record<string, (claim: Json, evidence: Json) => unknown> = {
  quote: (_c, e) => e.evidenceSnippet, url: (_c, e) => e.sourceUrl, title: (_c, e) => e.attribution.citationTitle, language: (_c, e) => e.sourceLanguage ?? "und",
  location: (_c, e) => e.snippetLocation ?? "", retrievedAt: (_c, e) => e.retrievedAt, hash: (_c, e) => e.sourceSnapshotHash
};
/** A presentation copy of a record claim in the copy's own field layout. */
function presentationCopy(template: Json | undefined, claim: Json) {
  const keys = template?.evidence?.[0] ? Object.keys(template.evidence[0]) : ["quote", "url", "title", "language", "location", "retrievedAt", "hash"];
  const out: Json = template ? clone(template) : { id: claim.id, text: claim.claimText, checkedAt: claim.lastCheckedAt };
  out.text = claim.claimText;
  if ("checkedAt" in out) out.checkedAt = claim.lastCheckedAt;
  if ("claimType" in out) out.claimType = claim.claimType;
  out.evidence = claim.evidence.map((e: Json) => Object.fromEntries(keys.filter(k => PRESENTATION_FIELDS[k]).map(k => [k, PRESENTATION_FIELDS[k](claim, e)])));
  return out;
}
const actionRow = (template: Json, claim: Json) => ({ ...clone(template), id: claim.id, text: claim.claimText,
  ...(template.claimType !== undefined ? { claimType: claim.claimType } : {}),
  evidence: claim.evidence.map((e: Json) => ({ quote: e.evidenceSnippet, url: e.sourceUrl, language: e.sourceLanguage ?? "und", hash: e.sourceSnapshotHash, location: e.snippetLocation ?? "" })) });

function relocateProjectionLinks(links: Json[], relocations: ReadonlyMap<string, string>) {
  for (const link of links) link.url = relocations.get(sourceKey(link.url, link.hash)) ?? link.url;
}

function relocateToolEvidence(tools: Json[], relocations: ReadonlyMap<string, string>) {
  for (const tool of tools) for (const evidence of tool.evidence ?? []) {
    evidence.sourceUrl = relocations.get(sourceKey(evidence.sourceUrl, evidence.snapshotHash)) ?? evidence.sourceUrl;
  }
}

const evidenceKeys = (topic: Json) => new Set<string>(topic.claims.flatMap((c: Json) => c.evidence.filter((e: Json) => e.hash).map((e: Json) => sourceKey(e.url, e.hash))));
function refreshTopicSources(topic: Json, before: Set<string>) {
  const after = evidenceKeys(topic);
  const removed = [...before].filter(k => !after.has(k));
  topic.sources = topic.sources.filter((s: Json) => !removed.includes(sourceKey(s.url, s.hash)));
  for (const k of after) if (!topic.sources.some((s: Json) => sourceKey(s.url, s.hash) === k)) { const [url, hash] = k.split("\u0000"); topic.sources.push({ url, hash }); }
}

export interface PageContext { slug: string; revision: string; summary: Json; tools: Json[]; changed: Set<string>; added: string[]; renamed: Record<string, string>; ps: PresentationDecision; projection?: Json; toolsTouched?: boolean; touchedTools?: Set<string>; addedToolNames?: Set<string>; retiredTools?: ReadonlyMap<string, string>; sourceRelocations?: ReadonlyMap<string, string> }

export function updateSchoolTopics(ctx: PageContext, school: Json, language: "en" | "zh") {
  const claims = new Map<string, Json>(ctx.summary.claims.map((c: Json) => [c.id, c]));
  for (const topic of [...school.topics, ...school.additionalTopics]) {
    const before = evidenceKeys(topic);
    const removed = new Set(ctx.ps.removePresentationGroups?.[topic.key] ?? []);
    for (const id of removed) {
      if (claims.has(id) || !topic.claims.some((group: Json) => group.id === id))
        fail(`Cannot remove presentation group ${id} from ${ctx.slug}/${topic.key}`);
    }
    for (const id of ctx.ps.removeTopicClaims?.[topic.key] ?? []) {
      if (!claims.has(id) || !topic.claims.some((group: Json) => group.id === id) || ctx.ps.addTopicClaims?.[topic.key]?.includes(id))
        fail(`Cannot detach canonical claim ${id} from ${ctx.slug}/${topic.key}`);
      removed.add(id);
    }
    let touched = removed.size > 0;
    if (touched) topic.claims = topic.claims.filter((group: Json) => !removed.has(group.id));
    topic.claims = topic.claims.map((c: Json) => { if (!ctx.changed.has(c.id)) return c; touched = true; return presentationCopy(c, claims.get(c.id)); });
    for (const r of ctx.ps.replacePresentationEvidence ?? []) {
      if (r.topic !== topic.key) continue;
      const group = topic.claims.find((c: Json) => c.id === r.claimId) ?? fail(`Presentation group ${r.claimId} missing in ${ctx.slug}/${topic.key}`);
      const shape = (e: Json) => { const keys = Object.keys(group.evidence[0]); return Object.fromEntries(keys.map(k => [k, e[k] ?? (k === "retrievedAt" ? undefined : "")]).filter(([, v]) => v !== undefined)); };
      if (r.evidenceIndex === "all") {
        group.evidence = r.withAll.map(shape);
        // Every quote is new, so the group was last checked when these captures were taken, not at the old date.
        const retrieved = newestRetrieved(group.evidence);
        if (group.checkedAt && retrieved) group.checkedAt = later(group.checkedAt, retrieved);
      } else { if (!group.evidence[r.evidenceIndex]) fail("Presentation evidence index missing"); group.evidence[r.evidenceIndex] = shape(r.with); }
      if (r.text) group.text = r.text;
      if (ctx.ps.presentationTitles?.[group.id]) group.text = ctx.ps.presentationTitles[group.id];
      touched = true;
    }
    for (const id of ctx.ps.addTopicClaims?.[topic.key] ?? []) {
      if (topic.claims.some((c: Json) => c.id === id)) continue;
      if (!claims.has(id)) fail(`addTopicClaims names ${id}, which is not a current claim of ${ctx.slug}`);
      const template = topic.claims.find((c: Json) => claims.has(c.id)) ?? topic.claims.find((c: Json) => c.evidence?.[0]?.hash);
      const copy = presentationCopy(template ? { ...clone(template), id, basisObjectType: template.basisObjectType === "source" ? undefined : template.basisObjectType } : undefined, claims.get(id));
      if (copy.basisObjectType === undefined) delete copy.basisObjectType;
      copy.id = id; topic.claims.push(copy); touched = true;
    }
    const summary = ctx.ps.topicSummaries?.[topic.key];
    if (summary) { topic.summary = summary[language]; touched = true; }
    const status = ctx.ps.statusOverrides?.[topic.key];
    if (status) { topic.status = status.status; topic.statusLabel = status[language]; }
    const scope = ctx.ps.topicScopes?.[topic.key];
    if (scope && !ctx.ps.convertToView) topic.scope = scope[language];
    const evidenceScope = ctx.ps.evidenceScopes?.[topic.key];
    if (evidenceScope) {
      if (typeof topic.evidenceScope !== "string") fail(`${ctx.slug}/${topic.key} has no evidence scope to replace`);
      topic.evidenceScope = evidenceScope;
    }
    if (touched) refreshTopicSources(topic, before);
    if (ctx.sourceRelocations?.size) {
      relocateProjectionLinks(topic.sources, ctx.sourceRelocations);
      for (const claim of topic.claims) relocateProjectionLinks(claim.evidence, ctx.sourceRelocations);
    }
  }
  const topicKeys = new Set([...school.topics, ...school.additionalTopics].map((t: Json) => t.key));
  for (const decisions of [ctx.ps.evidenceScopes, ctx.ps.addTopicClaims, ctx.ps.statusOverrides, ctx.ps.removePresentationGroups, ctx.ps.removeTopicClaims]) {
    for (const key of Object.keys(decisions ?? {})) if (!topicKeys.has(key)) fail(`Topic ${key} is not on ${ctx.slug}'s page`);
  }
  school.fingerprint = jsha(ctx.summary); school.revision = ctx.revision;
  school.checkedAt = later(school.checkedAt, ctx.summary.lastCheckedAt);
  if (typeof school.reviewedClaimCount === "number") school.reviewedClaimCount = ctx.summary.claims.length;
}

/** Apply the reviewed wording of page tool cards and rebind their Chinese copies to the finished cards. */
export function applyToolCards(ctx: PageContext, view: Json, parentTools: Json[], captures: Record<string, Capture> = {}) {
  const decisions = ctx.ps.toolCards ?? {};
  const copies: Json = { ...(view.toolDisplayCopy?.zh ?? {}) };
  for (const [before, after] of Object.entries(ctx.renamed)) {
    if (before !== after && Object.hasOwn(copies, before)) { copies[after] ??= copies[before]; delete copies[before]; }
  }
  for (const name of ctx.retiredTools?.keys() ?? []) delete copies[name];
  for (const [name, card] of Object.entries(decisions)) {
    const tool = view.tools.find((item: Json) => item.rawToolName === name) ?? fail(`Tool card ${name} missing on ${ctx.slug}'s page`);
    if (card.set) Object.assign(tool, card.set);
    if (card.keepParentEvidence) {
      const parent = parentTools.find((item: Json) => (ctx.renamed[item.rawToolName] ?? item.rawToolName) === name) ?? fail(`Tool card ${name} has no parent evidence on ${ctx.slug}'s page`);
      const key = (e: Json) => JSON.stringify([e.sourceUrl, e.snapshotHash, e.evidenceSnippet]);
      const present = new Set(tool.evidence.map(key));
      tool.evidence = [...clone(parent.evidence).filter((e: Json) => !present.has(key(e))), ...tool.evidence];
    }
    if (card.evidence) {
      tool.evidence = [...(card.keepParentEvidence ? tool.evidence : []), ...card.evidence.map(item => {
        const { capture } = captureFor(item, captures);
        return { sourceUrl: capture.sourceUrl, evidenceSnippet: item.quote, snapshotHash: capture.snapshotHash, reviewState: "agent_reviewed" };
      })];
    }
    if (card.zh) copies[name] = { ...card.zh };
  }
  for (const [name, copy] of Object.entries(copies) as [string, Json][]) {
    const tool = view.tools.find((item: Json) => item.rawToolName === name);
    if (!tool) { delete copies[name]; continue; }
    const basisSha256 = createHash("sha256").update(JSON.stringify(tool)).digest("hex");
    if (copy.basisSha256 !== undefined && copy.basisSha256 !== basisSha256) {
      if (ctx.touchedTools?.has(name) || Object.hasOwn(decisions, name)) fail(`${ctx.slug}: tool card ${name} changed; presentation.toolCards needs its Chinese copy`);
      continue; // Already unbound in the parent and not part of this correction.
    }
    copies[name] = { basisSha256, description: copy.description, howToObtain: copy.howToObtain, costToUser: copy.costToUser };
  }
  if (Object.keys(copies).length) view.toolDisplayCopy = { ...(view.toolDisplayCopy ?? {}), zh: copies };
}

export function updateView(ctx: PageContext, view: Json, school: Json, oldFingerprint: string, captures: Record<string, Capture> = {}) {
  const parentTools: Json[] = clone(view.tools ?? []);
  const claims = new Map<string, Json>(ctx.summary.claims.map((c: Json) => [c.id, c]));
  view.school = clone(school);
  view.claims = clone(ctx.summary.claims); view.sources = clone(ctx.summary.officialSources);
  if (view.sourceBundleSha256 === oldFingerprint || ctx.ps.convertToView) view.sourceBundleSha256 = school.fingerprint;
  // Tool cards keep their directory label; source-bearing fields follow the canonical record.
  // A view keeps its own tool cards (pipeline V6 pages curate them); only cards of tools this correction changes follow
  // the canonical record. A view without cards (new or converted) gets the record's tools.
  const fromRecords = (): Json[] => ctx.tools.map(t => { const old = view.tools?.find((x: Json) => x.rawToolName === t.rawToolName || ctx.renamed[x.rawToolName] === t.rawToolName); return old?.relationship ? { ...clone(t), relationship: old.relationship } : clone(t); });
  const hadToolCards = Boolean(view.tools?.length);
  if (!Array.isArray(view.tools) || (!view.tools.length && ctx.tools.length) || ctx.toolsTouched === undefined) view.tools = fromRecords();
  else if (ctx.touchedTools?.size) {
    const rebuilt = fromRecords();
    view.tools = view.tools.map((card: Json) => {
      const name = ctx.renamed[card.rawToolName] ?? card.rawToolName;
      return ctx.touchedTools!.has(name) ? rebuilt.find((t: Json) => t.rawToolName === name) ?? card : card;
    });
  }
  if (ctx.addedToolNames?.size) {
    const listed = new Set(view.tools.map((tool: Json) => tool.rawToolName));
    view.tools.push(...fromRecords().filter(tool => ctx.addedToolNames!.has(tool.rawToolName) && !listed.has(tool.rawToolName)));
    if (!hadToolCards && view.toolDisplayMode === "historical_discovery" &&
        view.tools.every((tool: Json) => ctx.addedToolNames!.has(tool.rawToolName))) {
      delete view.toolDisplayMode;
    }
  }
  if (ctx.retiredTools?.size) {
    for (const [duplicate, retained] of ctx.retiredTools) {
      if (view.tools.some((tool: Json) => tool.rawToolName === duplicate) &&
          !view.tools.some((tool: Json) => tool.rawToolName === retained)) {
        fail(`${ctx.slug}: duplicate tool retirement is missing the retained tool card ${retained}`);
      }
    }
    view.tools = view.tools.filter((tool: Json) => !ctx.retiredTools!.has(tool.rawToolName));
  }
  if (ctx.sourceRelocations?.size) relocateToolEvidence(view.tools, ctx.sourceRelocations);
  if (ctx.ps.toolCards || (ctx.toolsTouched && view.toolDisplayCopy)) applyToolCards(ctx, view, parentTools, captures);
  if (Array.isArray(view.scopedToolNames)) {
    const scopedNames = view.scopedToolNames.map((n: string) => ctx.retiredTools?.get(n) ?? ctx.renamed[n] ?? n);
    view.scopedToolNames = ctx.retiredTools?.size ? [...new Set(scopedNames)] : scopedNames;
  }
  if (view.claimScopes || ctx.ps.claimScopes) {
    const missing = Object.entries(ctx.ps.claimScopes ?? {}).filter(([id, scope]) => scope === null && !Object.hasOwn(view.claimScopes ?? {}, id)).map(([id]) => id);
    if (missing.length) fail(`No claim scope to remove on ${ctx.slug}: ${missing[0]}`);
    view.claimScopes = Object.fromEntries(Object.entries({ ...(view.claimScopes ?? {}), ...(ctx.ps.claimScopes ?? {}) }).filter(([, scope]) => scope !== null));
  }
  if (ctx.ps.gaps) {
    const missing = Object.keys(ctx.ps.gaps).filter(gap => !(view.gaps as string[]).includes(gap));
    if (missing.length) fail(`Gap text to replace is not on ${ctx.slug}: ${missing[0].slice(0, 80)}`);
    view.gaps = view.gaps.flatMap((g: string) => !Object.hasOwn(ctx.ps.gaps!, g) ? [g] : ctx.ps.gaps![g] === null ? [] : [ctx.ps.gaps![g]]);
  }
  const dispositions = ctx.ps.dispositions ?? {};
  if (Object.keys(dispositions).length && !view.claimDispositions) fail(`${ctx.slug} does not disposition its claims; place added claims with claim.topics instead of presentation.dispositions`);
  if (view.claimDispositions) {
    for (const id of new Set([...ctx.added, ...Object.keys(dispositions)])) {
      const existing = view.claimDispositions.find((d: Json) => d.claimId === id);
      const declared = Object.hasOwn(dispositions, id) ? dispositions[id] : undefined;
      if (existing && !declared) continue;
      if (!declared) fail(`New claim ${id} needs presentation.dispositions.${id} (mode, scope, reason): ${ctx.slug} dispositions every claim`);
      const fields = { mode: declared.mode, scope: declared.scope, reason: declared.reason };
      if (existing) {
        if (declared.mode !== existing.mode && !ctx.changed.has(id)) fail(`${ctx.slug}: disposition mode change requires a claim correction for ${id}`);
        Object.assign(existing, fields);
      } else {
        if (!ctx.added.includes(id)) fail(`${ctx.slug}: disposition has no existing or added claim ${id}`);
        view.claimDispositions.push({ claimId: id, ...fields, historyHref: `/changes/${ctx.slug}` });
      }
    }
    view.claimDispositions = view.claimDispositions.map((d: Json) => ({ ...d, claimSha256: jsha(claims.get(d.claimId) ?? fail(`Disposition for missing claim ${d.claimId}`)), ...(ctx.ps.dispositionReasons?.[d.claimId] ? { reason: ctx.ps.dispositionReasons[d.claimId] } : {}) }));
  }
  for (const [key, s] of Object.entries(ctx.ps.topicSummaries ?? {})) {
    if (!view.topicSummaries?.[key]) fail(`Topic ${key} missing in the ${ctx.slug} view`);
    view.topicSummaries[key] = { en: s.en, zh: s.zh };
    const t = view.studentActions?.topics?.[key]; if (t) { t.en = s.en; t.zh = s.zh; }
  }
  for (const [key, s] of Object.entries(ctx.ps.topicScopes ?? {})) {
    if (view.topicScopes?.[key]) view.topicScopes[key] = { en: s.en, zh: s.zh };
    const t = view.studentActions?.topics?.[key]; if (t) { t.meaningEn = s.en; t.meaningZh = s.zh; }
  }
  for (const [key, s] of Object.entries(ctx.ps.statusOverrides ?? {})) {
    const labelKey = `${key}:status`;
    const existing = view.topicLabels && Object.hasOwn(view.topicLabels, labelKey) ? view.topicLabels[labelKey] : undefined;
    if (!existing || typeof existing !== "object" || Array.isArray(existing)) fail(`Topic status label ${labelKey} missing in the ${ctx.slug} view`);
    view.topicLabels[labelKey] = { ...existing, en: s.en, zh: s.zh };
  }
  const sa = view.studentActions;
  if (!sa && (ctx.ps.studentGuideScope || ctx.ps.studentGuideActions?.length)) fail(`${ctx.slug}: student guide missing`);
  if (sa) {
    if (ctx.ps.studentGuideScope) sa.scope = { ...ctx.ps.studentGuideScope };
    for (const { side, before, action } of ctx.ps.studentGuideActions ?? []) {
      const actions: StudentAction[] = sa[side];
      const matches = actions.flatMap((entry, index) => entry.en === before ? [index] : []);
      if (matches.length !== 1) fail(`${ctx.slug}: expected one original guide action on ${side}: ${before}`);
      for (const id of action.claimIds) {
        const claim = claims.get(id);
        if (!claim && sa.claims[id]?.evidence?.length) continue;
        const disposition = view.claimDispositions?.find((entry: Json) => entry.claimId === id);
        if (!claim?.evidence.length || !["agent_reviewed", "human_reviewed"].includes(claim.reviewState) ||
            (disposition && disposition.mode !== "scoped_reference")) fail(`${ctx.slug}: invalid guide evidence claim ${id}`);
        const scope = view.claimScopes?.[id] ?? disposition?.scope;
        sa.claims[id] ??= actionRow({ claimType: claim.claimType, ...(scope ? { scope } : {}) }, claim);
      }
      actions[matches[0]] = clone(action);
    }
    if (ctx.ps.removePresentationGroups) {
      const references = new Set([...sa.do, ...sa.dont].flatMap((action: StudentAction) => action.claimIds)
        .concat(Object.values(sa.procedures as Record<string, string[]>).flat()));
      for (const [id, row] of Object.entries(sa.claims) as [string, Json][]) {
        const ref = row.basisRef;
        if (!ref || !ctx.ps.removePresentationGroups[ref.topicKey]?.includes(ref.groupId)) continue;
        if (references.has(id)) fail(`${ctx.slug}: retired presentation group still supports guide claim ${id}`);
        delete sa.claims[id];
      }
    }
    for (const [id, row] of Object.entries(sa.claims) as [string, Json][]) {
      if (claims.has(id) && ctx.changed.has(id)) sa.claims[id] = actionRow(row, claims.get(id));
      const ref = row.basisRef;
      if (row.basisObjectType === "presentation_evidence" && ref &&
          ctx.ps.replacePresentationEvidence?.some(change => change.topic === ref.topicKey && change.claimId === ref.groupId)) {
        const topic = [...school.topics, ...school.additionalTopics].find(item => item.key === ref.topicKey);
        const group = topic?.claims.find((item: Json) => item.id === ref.groupId) ??
          fail(`Updated presentation evidence group is missing for ${ctx.slug}/${id}`);
        // The guide row quotes its evidence group, so a reworded group must not leave the superseded sentence behind.
        const reworded = ctx.ps.replacePresentationEvidence.find(change => change.topic === ref.topicKey && change.claimId === ref.groupId && change.text);
        if (reworded && row.summaryZh && !reworded.textZh) fail(`${ctx.slug}: reworded evidence group ${id} needs textZh for the student guide`);
        sa.claims[id] = { ...row, ...(reworded ? { text: reworded.text, ...(row.summaryZh ? { summaryZh: reworded.textZh } : {}) } : {}), evidence: group.evidence.map((e: Json) => ({
          quote: e.quote, url: e.url, language: e.language, hash: e.hash, location: e.location,
        })) };
      }
      const evidenceScope = row.basisObjectType === "presentation_evidence" ? ctx.ps.evidenceScopes?.[ref?.topicKey] : undefined;
      // Topic-wide corrections must not overwrite the separately bound scope of a guide item.
      if (evidenceScope && row.scopeZh === undefined) sa.claims[id].scope = evidenceScope;
      if (ctx.sourceRelocations?.size) relocateProjectionLinks(sa.claims[id].evidence, ctx.sourceRelocations);
    }
    sa.recordSha256 = jsha(view.claims); sa.schoolFingerprint = school.fingerprint; sa.universityRevisionId = ctx.revision;
  }
  if (view.publication) view.publication = { ...view.publication, releaseId: ctx.revision };
  // Receipts are added only in finalize, after the named independent review.
  delete view.presentationEvidenceAcceptance; delete view.toolPresentationAcceptance; delete view.completenessReview;
  if (view.editorialProjection) { view.editorialProjection = { ...view.editorialProjection, canonicalRecordSha256: school.fingerprint, contentSha256: editorialContentHash(view), reviewState: "pending_independent_presentation_review" }; delete view.editorialProjection.acceptance; }
}

/** Complete bilingual view from the accepted compact projection (schools that relied on frozen legacy inputs). */
export function convertToView(ctx: PageContext, en: Json, zh: Json, existing: Json | undefined) {
  const p = ctx.projection ?? fail(`No compact projection for ${ctx.slug}`);
  const all = (school: Json) => [...school.topics, ...school.additionalTopics];
  const keys = all(en).map((t: Json) => t.key);
  const enTopic = (k: string) => all(en).find((t: Json) => t.key === k), zhTopic = (k: string) => all(zh).find((t: Json) => t.key === k);
  const topicLabels: Json = {}, topicSummaries: Json = {}, topicScopes: Json = {};
  for (const k of keys) {
    const pt = p.topics[k] ?? fail(`Projection lacks topic ${k} for ${ctx.slug}`);
    if (p.topicBasis?.[k] !== undefined && p.topicBasis[k] !== enTopic(k).summary && !ctx.ps.topicSummaries?.[k]) fail(`Projection basis drift ${ctx.slug}/${k}: supply topicSummaries.${k}`);
    const so = ctx.ps.statusOverrides?.[k];
    topicLabels[k] = { en: enTopic(k).title, zh: zhTopic(k).title };
    topicLabels[k + ":status"] = so ? { en: so.en, zh: so.zh } : { en: enTopic(k).statusLabel, zh: zhTopic(k).statusLabel };
    topicSummaries[k] = ctx.ps.topicSummaries?.[k] ? { en: ctx.ps.topicSummaries[k].en, zh: ctx.ps.topicSummaries[k].zh } : { en: pt.en, zh: pt.zh };
    topicScopes[k] = ctx.ps.topicScopes?.[k] ? { en: ctx.ps.topicScopes[k].en, zh: ctx.ps.topicScopes[k].zh } : { en: pt.meaningEn, zh: pt.meaningZh };
  }
  const claims = new Map<string, Json>(ctx.summary.claims.map((c: Json) => [c.id, c]));
  const studentActions: Json = { slug: ctx.slug, name: en.name, experience: p.experience ?? "compact_evidence", presentationRevision: p.presentationRevision, recordSha256: "", schoolFingerprint: "", universityRevisionId: ctx.revision,
    scope: clone(p.scope), do: clone(p.do), dont: clone(p.dont), procedures: clone(p.procedures),
    claims: Object.fromEntries(Object.entries(p.claims).map(([id, row]: [string, Json]) => [id, claims.has(id) ? actionRow(row, claims.get(id)) : clone(row)])),
    topics: Object.fromEntries(keys.map((k: string) => [k, { en: topicSummaries[k].en, zh: topicSummaries[k].zh, meaningEn: topicScopes[k].en, meaningZh: topicScopes[k].zh }])), images: clone(p.images ?? []) };
  for (const row of Object.values(studentActions.claims) as Json[]) if (!claims.has(row.id) && row.basisObjectType !== "published_supplement") fail(`Projection action row ${row.id} is not a current claim (${ctx.slug})`);
  const base = existing ? clone(existing) : {};
  return { ...base, schemaVersion: "uapt-v6-local-view-v1", publicationApproved: false, sourceBundleSha256: "", school: {}, claims: [], sources: [], tools: [], gaps: [...(base.gaps ?? []), ...(ctx.ps.addGaps ?? [])], remainingRecordKeys: base.remainingRecordKeys ?? [],
    topicLabels, topicSummaries, topicScopes, studentActions,
    hero: base.hero ?? { title: { en: en.name, zh: ctx.ps.heroTitleZh ?? zh.name }, scope: { en: p.scope.en, zh: p.scope.zh }, images: { hero: "", do: "", dont: "" }, actions: { do: [], dont: [] } },
    publication: { releaseId: ctx.revision, kind: "v6_presentation_integration" },
    editorialProjection: { schemaVersion: "uapt-v6-editorial-projection-v1", canonicalRecordSha256: "", contentSha256: "", reviewState: "pending_independent_presentation_review", researchApprovalGranted: false, publicationApprovalGranted: false } };
}

export function alignTopicsToView(view: Json, school: Json, language: "en" | "zh") {
  for (const topic of [...school.topics, ...school.additionalTopics]) {
    topic.title = view.topicLabels[topic.key][language]; topic.statusLabel = view.topicLabels[topic.key + ":status"][language];
    topic.summary = view.topicSummaries[topic.key][language]; topic.scope = view.topicScopes[topic.key][language];
  }
}

/** Exact-content presentation and completeness receipts for the named (independent) reviewer. */
export function addReceipts(pages: Json, records: Json, slugs: string[], reviewer: string, reviewedAt: string) {
  for (const slug of slugs) for (const data of Object.values(pages.locales) as Json[]) {
    const view = data.views?.[slug]; if (!view) continue;
    const school = data.schools.find((s: Json) => s.slug === slug);
    if (view.editorialProjection) {
      const contentSha256 = editorialContentHash(view);
      view.editorialProjection = { ...view.editorialProjection, canonicalRecordSha256: school.fingerprint, contentSha256, reviewState: "accepted_presentation", acceptance: { contentSha256, reviewer, reviewedAt, scope: "presentation_only" } };
      view.presentationEvidenceAcceptance = { schemaVersion: "uapt-v6-presentation-evidence-acceptance-v1", canonicalRecordSha256: school.fingerprint, contentSha256, evidenceSha256: presentationEvidenceHash(view), reviewer, reviewedAt, scope: "presentation_only" };
    }
    // Only scope-only corrections retain the prior tool receipt. The release contract still verifies its hashes.
    if (!view.toolPresentationAcceptance && !isDeepStrictEqual(view.tools.map((t: Json) => { const { relationship: _r, ...rest } = t; return rest; }), records.toolsBySlug[slug]))
      view.toolPresentationAcceptance = { schemaVersion: "uapt-v6-tool-presentation-acceptance-v1", canonicalToolsSha256: jsha(records.toolsBySlug[slug]), displaySha256: toolPresentationHash(view), reviewer, reviewedAt, scope: "presentation_only" };
    view.completenessReview = { schemaVersion: "uapt-v6-completeness-review-v1", contentSha256: v6CompletenessContentHash({ school, bundle: view }), reviewer, reviewedAt, scope: "presentation_only", policySemanticsApproved: false };
  }
}

export interface Selected { revision: string; records: Json; pages: Json; history: Json }
export interface CandidateResult { records: Json; pages: Json; history: Json; report: Json; touched: Record<string, string[]>; presentation: Record<string, PresentationDecision> }

/** Rebinding the summaries to the new record also vouches for them, so one that cites a corrected claim needs a decision. */
export function rebindAnalysis(records: Json, slug: string, recordSha256: string, corrected: string[], summaries: Record<string, string> = {}) {
  const override = records.analysisOverrides?.[slug];
  const dimensions: Json = clone(override?.dimensions ?? {});
  for (const [key, summary] of Object.entries(summaries)) {
    if (!dimensions[key] || !summary.trim()) fail(`${slug}: analysisSummaries.${key} names no current comparison summary or is empty`);
    dimensions[key].summary = summary;
  }
  const open = Object.keys(dimensions).filter(key => summaries[key] === undefined && dimensions[key].claimIds.some((id: string) => corrected.includes(id)));
  if (open.length) fail(`${slug}: comparison summaries cite a corrected claim; decide analysisSummaries for ${open.join(", ")}`);
  if (override) records.analysisOverrides[slug] = { ...override, dimensions, recordSha256 };
}

/**
 * Apply the decisions to the selected V6 revision. Only the named schools
 * change; Claim IDs never disappear and held claims stay held.
 */
function restoreGuideScopes(data: Json, slug: string, revision: string, scopes: NonNullable<PresentationDecision["guideRowScopes"]>) {
  const school = data.schools.find((s: Json) => s.slug === slug), view = data.views?.[slug];
  if (!school || !view?.editorialProjection || !view.publication || !isDeepStrictEqual(view.school, school))
    fail(`${slug}: expected a matching published editorial view`);
  const guide = view.studentActions;
  for (const [id, { before, en, zh }] of Object.entries(scopes)) {
    const row = guide.claims[id], ref = row?.basisRef;
    const topic = [...school.topics, ...school.additionalTopics].find(t => t.key === ref?.topicKey);
    const group = topic?.claims.find((g: Json) => g.id === ref.groupId);
    if (!group || row.id !== id || row.basisObjectType !== "presentation_evidence" ||
        row.scope !== before || before !== (topic.evidenceScope ?? topic.scope) ||
        row.scopeZh !== undefined || group.scope !== undefined || group.scopeZh !== undefined)
      fail(`${slug}/${id}: expected a legacy guide row bound to the previous topic scope`);
    for (const item of [row, group]) Object.assign(item, { scope: en, scopeZh: zh });
  }
  school.revision = guide.universityRevisionId = view.publication.releaseId = revision;
  view.school = clone(school);
  delete view.presentationEvidenceAcceptance;
  delete view.completenessReview;
  const projection = view.editorialProjection;
  projection.contentSha256 = editorialContentHash(view);
  projection.reviewState = "pending_independent_presentation_review";
  delete projection.acceptance;
}

export function buildCandidate(selected: Selected, decisions: CorrectionDecisions, options: { publishedAt: string; projections: Record<string, Json>; summaryAt: (revision: string, slug: string) => Json | undefined }): CandidateResult {
  const records = clone(selected.records), pages = clone(selected.pages), history = clone(selected.history);
  const { revision } = decisions, at = options.publishedAt;
  if (selected.revision === revision || Object.values(records.recordRevisions as Record<string, Json>).some(pin => pin.universityRevisionId === revision)) fail(`Revision ${revision} already exists`);
  const slugs = Object.keys(decisions.schools);
  const report: Json = { schemaVersion: "uapt-content-correction-prepare-v1", revision, parentRevision: selected.revision, publishedAt: at, schools: {} };
  const touched: Record<string, string[]> = {}, presentation: Record<string, PresentationDecision> = {};
  records.revision = revision; records.publishedAt = at; records.parentRevisionId = selected.revision; records.changeSummary = decisions.changeSummary;
  pages.releaseId = revision; pages.publishedAt = at; pages.parentRevisionId = selected.revision; pages.changeSummary = decisions.changeSummary; pages.publicationKind = "scoped_record_correction";
  history.basisRevision = revision;
  for (const slug of slugs) {
    if (!pages.slugs.includes(slug)) fail(`Not a published V6 school: ${slug}`);
    const i = records.summaries.findIndex((s: Json) => s.entity.slug === slug);
    const before = records.summaries[i], summary = clone(before);
    const oldFingerprint = jsha(before), pin = records.recordRevisions[slug];
    if (pin.recordSha256 !== oldFingerprint) fail(`Parent fingerprint drift: ${slug}`);
    const display = decisions.schools[slug].presentation;
    if (display?.guideRowScopes) {
      const previousRevisionId = resolvePreviousRevision(slug, [pin.universityRevisionId, selected.revision], oldFingerprint, options.summaryAt);
      for (const data of Object.values(pages.locales)) restoreGuideScopes(data, slug, revision, display.guideRowScopes);
      records.recordRevisions[slug] = { ...pin, universityRevisionId: revision, previousRevisionId, publishedAt: at };
      records.changesBySlug[slug] = { addedClaimIds: [], updatedClaimIds: [], heldClaimIds: [] };
      presentation[slug] = display;
      touched[slug] = [];
      report.schools[slug] = { previousRevisionId, previousRecordSha256: oldFingerprint, recordSha256: oldFingerprint,
        addedClaimIds: [], correctedClaimIds: [], claimCount: { before: before.claims.length, after: before.claims.length },
        guideRowScopes: Object.keys(display.guideRowScopes).length };
      continue;
    }
    const { added, updated } = applyClaims(decisions, slug, summary, at);
    const relocation = relocateRecordSources(decisions, slug, summary);
    const corrected = [...new Set([...updated, ...relocation.claimIds])];
    publicEntitySummarySchema.parse(summary);
    const afterIds = summary.claims.map((c: Json) => c.id);
    if (before.claims.some((c: Json) => !afterIds.includes(c.id))) fail(`A Claim ID disappeared: ${slug}`);
    if ((records.heldBySlug[slug] ?? []).some((h: Json) => afterIds.includes(h.id))) fail(`Held claim promoted: ${slug}`);
    records.summaries[i] = summary;
    let snapshotStatusChange;
    const snapshotBasis = decisions.schools[slug].invalidateSnapshotBasis;
    if (snapshotBasis) {
      const snapshot = policySnapshotSchema.parse(records.snapshots[slug]);
      if (snapshot.basisFingerprint !== snapshotBasis || snapshot.overallStatus !== "strong" ||
          validatePolicySnapshotAgainstPublicData(snapshot, before, records.datasetReleaseId).effectiveStatus !== "strong") {
        fail(`Snapshot invalidation does not match a strong parent snapshot: ${slug}`);
      }
      const validation = validatePolicySnapshotAgainstPublicData(snapshot, summary, records.datasetReleaseId);
      if (validation.effectiveStatus === "strong") fail(`Snapshot basis did not become invalid: ${slug}`);
      const statusReasons = [...new Set(validation.issues.map(issue => issue.code))];
      records.snapshots[slug] = policySnapshotSchema.parse({
        ...snapshot, overallStatus: validation.effectiveStatus, statusReasons,
      });
      snapshotStatusChange = { basisFingerprint: snapshotBasis, previous: snapshot.overallStatus,
        current: validation.effectiveStatus, statusReasons };
    }
    const tools: Json[] = records.toolsBySlug[slug] = clone(records.toolsBySlug[slug] ?? []);
    const renamed = applyTools(decisions, slug, tools, summary.entity.name);
    for (const retired of decisions.schools[slug].retireSupersededSources ?? []) {
      if (tools.some(tool => tool.evidence?.some((evidence: Json) => evidence.sourceUrl === retired.sourceUrl))) {
        fail(`Superseded source still supports an active tool: ${slug}/${retired.id}`);
      }
    }
    if (relocation.urls.size) relocateToolEvidence(tools, relocation.urls);
    const fingerprint = jsha(summary);
    const previousRevisionId = resolvePreviousRevision(slug, [pin.universityRevisionId, selected.revision], oldFingerprint, options.summaryAt);
    records.recordRevisions[slug] = { ...pin, universityRevisionId: revision, previousRevisionId, recordSha256: fingerprint, publishedAt: at, ...(pin.schoolFingerprint ? { schoolFingerprint: fingerprint } : {}) };
    records.changesBySlug[slug] = { addedClaimIds: added, updatedClaimIds: corrected, heldClaimIds: [] };
    rebindAnalysis(records, slug, fingerprint, corrected, decisions.schools[slug].analysisSummaries);
    // claim.topics is shorthand for presentation.addTopicClaims.
    const ps: PresentationDecision = clone(decisions.schools[slug].presentation ?? {});
    for (const claim of decisions.schools[slug].claims) for (const key of claim.topics ?? []) (ps.addTopicClaims ??= {})[key] = [...new Set([...(ps.addTopicClaims[key] ?? []), claim.id])];
    presentation[slug] = ps; touched[slug] = [...added, ...corrected];
    const retiredTools = new Map((decisions.schools[slug].retireToolDuplicates ?? []).map(({ duplicate, retain }) => [duplicate, renamed[retain] ?? retain]));
    const addedToolNames = new Set((decisions.schools[slug].addTools ?? []).map(tool => tool.record.rawToolName));
    const toolChanges = (decisions.schools[slug].tools?.length ?? 0) + retiredTools.size + addedToolNames.size;
    const ctx: PageContext = { slug, revision, summary, tools, changed: new Set([...added, ...updated]), added, renamed, ps, projection: options.projections[slug], toolsTouched: toolChanges > 0, touchedTools: new Set((decisions.schools[slug].tools ?? []).map(t => renamed[t.match] ?? (t.set?.rawToolName as string | undefined) ?? t.match)), addedToolNames, retiredTools, sourceRelocations: relocation.urls };
    const reextracted: number[] = [];
    const converted = ps.convertToView ? convertToView(ctx, selected.pages.locales.en.schools.find((s: Json) => s.slug === slug), selected.pages.locales.zh.schools.find((s: Json) => s.slug === slug), selected.pages.locales.en.views[slug]) : undefined;
    for (const [locale, data] of Object.entries(pages.locales) as [string, Json][]) {
      const language = locale === "zh" ? "zh" : "en";
      const school = data.schools.find((s: Json) => s.slug === slug);
      updateSchoolTopics(ctx, school, language);
      if (converted) { alignTopicsToView(converted, school, language); data.views[slug] = clone(converted); delete data.localEvidence[slug]; }
      if (data.views[slug]) updateView(ctx, data.views[slug], school, oldFingerprint, decisions.captures);
      if (data.entities?.[slug] && ps.entitySummary) data.entities[slug] = { ...data.entities[slug], summary: ps.entitySummary[language] };
      if (ps.reextractedEvidence?.length) {
        const counts = applyReextractedEvidence(ps.reextractedEvidence, decisions.captures, [school, data.views[slug], data.localEvidence?.[slug]].filter(Boolean));
        counts.forEach((n, index) => { reextracted[index] = (reextracted[index] ?? 0) + n; });
      }
    }
    for (const [index, item] of (ps.reextractedEvidence ?? []).entries()) if (!reextracted[index]) fail(`reextractedEvidence ${item.capture} matched no page evidence on ${slug}`);
    report.schools[slug] = { previousRevisionId, previousRecordSha256: oldFingerprint, recordSha256: fingerprint, addedClaimIds: added, correctedClaimIds: corrected,
      claimCount: { before: before.claims.length, after: afterIds.length }, convertedToView: Boolean(ps.convertToView), toolChanges,
      ...(snapshotStatusChange ? { snapshotStatusChange } : {}),
      ...(retiredTools.size ? { retiredToolDuplicates: Object.fromEntries(retiredTools) } : {}),
      ...(relocation.urls.size ? { relocatedSourceIds: decisions.schools[slug].relocateSources!.map(row => row.sourceId) } : {}),
      ...(decisions.schools[slug].retireSupersededSources?.length ? { retiredSupersededSourceIds: decisions.schools[slug].retireSupersededSources!.map(row => row.id) } : {}),
      ...(decisions.schools[slug].removeTrackerSourceAttributions?.length ? { removedTrackerSourceIds: decisions.schools[slug].removeTrackerSourceAttributions!.map(row => row.id) } : {}),
      ...(ps.reextractedEvidence?.length ? { reextractedEvidence: ps.reextractedEvidence.map((item, index) => ({ capture: item.capture, strings: reextracted[index] })) } : {}) };
  }
  return { records, pages, history, report, touched, presentation };
}
