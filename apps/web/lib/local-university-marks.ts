import registry from "./university-marks-local.json";
import published from "./university-marks-published.json";
import titles from "./university-marks-title.json";

export type UniversityMarkSize = "hero" | "small" | "chip" | "directory";

interface MarkEntry {
  file: string;
  width: number;
  height: number;
  minimumWidth: number;
  maximumWidth: number | null;
  minimumDisplaySlot?: number[] | null;
  backing: string;
  role: string;
  limitations: string[];
  publicationApproved: boolean;
  publicUseReviewRequired: boolean;
  legacyGeometryCorrection?: boolean;
}
interface LocalCompactMark extends MarkEntry {
  actual32Accepted: boolean;
}

/** Explicit local preview; this registry never supplies a production mark. */
export function getLocalCompactMark(slug: string, size: UniversityMarkSize) {
  if (process.env.NODE_ENV !== "development" || size === "hero") return undefined;
  return selectCompactMark(registry.entries, slug, size);
}

/** Two explicitly selected local title candidates; never read by production. */
export function getLocalTitleMark(slug: string, size: UniversityMarkSize) {
  if (process.env.NODE_ENV !== "development" || size !== "hero") return undefined;
  return selectTitleMark(registry.titleEntries, slug);
}

/** Only explicitly exported title variants may fill a missing production hero. */
export function getExportedTitleMark(slug: string) {
  const mark = selectTitleMark(titles.entries, slug);
  return mark ? {...mark, source: `${titles.assetPrefix}/${mark.file}`} : undefined;
}

export function legacyTitleBacking(slug: string) {
  return (titles.legacyBacking as Record<string, string>)[slug];
}

function selectTitleMark(entries: Record<string, MarkEntry>, slug: string) {
  const mark = entries[slug];
  if (!mark || mark.role !== "title") return undefined;
  const scale = Math.min(1, (mark.maximumWidth ?? 96) / mark.width);
  if (mark.width * scale < mark.minimumWidth - 0.01) return undefined;
  return {...mark, displayWidth:mark.width * scale, displayHeight:mark.height * scale,
    frameWidth:undefined, frameHeight:undefined};
}

/** Explicitly exported compact assets; source approval flags and use limits stay intact. */
export function getPublishedCompactMark(slug: string, size: UniversityMarkSize) {
  if (size === "hero") return undefined;
  const mark = selectCompactMark(published.entries, slug, size);
  return mark ? {...mark, source: `${published.assetPrefix}/${mark.file}`} : undefined;
}

function selectCompactMark(entries: Record<string, LocalCompactMark>, slug: string, size: UniversityMarkSize) {
  const mark = entries[slug];
  const slot = size === "directory" ? Math.max(64, mark?.minimumWidth ?? 0) : size === "chip" ? 24 : 32;
  if (!mark || mark.role !== "compact" || slot < mark.minimumWidth) return undefined;
  if (mark.minimumDisplaySlot && (slot < mark.minimumDisplaySlot[0] || slot < mark.minimumDisplaySlot[1])) return undefined;
  if (slot <= 32 && !mark.actual32Accepted) return undefined;
  const dedicatedSlot = mark.minimumDisplaySlot?.[0] === 44 && mark.minimumDisplaySlot?.[1] === 56;
  const scale = Math.min(1, dedicatedSlot ? Math.min(44 / mark.width, 56 / mark.height) : slot / Math.max(mark.width, mark.height),
    mark.maximumWidth ? mark.maximumWidth / mark.width : 1);
  const displayWidth = mark.width * scale;
  const displayHeight = mark.height * scale;
  // Larger minimum widths refer to visible content, not just the carrier box.
  if (mark.minimumWidth > 32 && displayWidth < mark.minimumWidth - 0.01) return undefined;
  return { ...mark, displayWidth, displayHeight,
    frameWidth: size === "directory" ? Math.max(64, displayWidth + 8) : undefined,
    frameHeight: size === "directory" ? Math.max(64, displayHeight + 8) : undefined,
  };
}

export function isLocalMarkFile(filename: string) {
  return process.env.NODE_ENV === "development" && /^[a-f0-9]{64}\.webp$/.test(filename)
    && [...Object.values(registry.entries),...Object.values(registry.titleEntries)].some(mark => mark.file === filename);
}

/** Prevent an old undersized image from bypassing the current role minimum. */
export function requiresLocalCompactGeometry(slug: string) {
  const entries: Record<string, LocalCompactMark> = registry.entries;
  return process.env.NODE_ENV === "development" && Boolean(entries[slug]?.legacyGeometryCorrection);
}

export function requiresPublishedCompactGeometry(slug: string) {
  return Boolean((published.entries as Record<string, LocalCompactMark>)[slug]?.legacyGeometryCorrection);
}
