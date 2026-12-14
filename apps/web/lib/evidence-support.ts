import type { SupportedLocale } from "./i18n";

/**
 * What readers see in place of a confidence percentage: how much quoted evidence
 * backs a claim, and from how many distinct sources. Both are plain counts of the
 * published record; neither is a score.
 */
export function countEvidenceSupport(evidence: readonly { sourceUrl: string }[]): { excerpts: number; sources: number } {
  return { excerpts: evidence.length, sources: new Set(evidence.map((item) => item.sourceUrl)).size };
}

const LABEL: Readonly<Record<SupportedLocale, string>> = {
  en: "Supporting evidence",
  zh: "支持证据",
  fr: "Preuves citées",
  pl: "Cytowane dowody",
  es: "Evidencia citada",
  nl: "Geciteerd bewijs",
  ms: "Bukti dipetik",
};

export const EVIDENCE_SUPPORT_SOURCE_TEXT = "Supporting evidence";

export function evidenceSupportLabel(locale: SupportedLocale, sharedUiText: Readonly<Record<string, string>> = {}): string {
  return sharedUiText[EVIDENCE_SUPPORT_SOURCE_TEXT] ?? LABEL[locale] ?? LABEL.en;
}

export function formatEvidenceSupport(counts: { excerpts: number; sources: number }, locale: SupportedLocale): string {
  const { excerpts, sources } = counts;
  switch (locale) {
    case "zh":
      return `${excerpts} 条证据，来自 ${sources} 个来源`;
    case "fr":
      return `extraits : ${excerpts} · sources : ${sources}`;
    case "pl":
      return `fragmenty: ${excerpts} · źródła: ${sources}`;
    case "es":
      return `extractos: ${excerpts} · fuentes: ${sources}`;
    case "nl":
      return `fragmenten: ${excerpts} · bronnen: ${sources}`;
    case "ms":
      return `petikan: ${excerpts} · sumber: ${sources}`;
    default:
      return `${excerpts} ${excerpts === 1 ? "excerpt" : "excerpts"} from ${sources} ${sources === 1 ? "source" : "sources"}`;
  }
}

/** A short line for the technical-details disclosure that holds hashes, IDs and locators. */
const TECHNICAL_DETAILS: Readonly<Record<SupportedLocale, string>> = {
  en: "Technical details",
  zh: "技术详情",
  fr: "Détails techniques",
  pl: "Szczegóły techniczne",
  es: "Detalles técnicos",
  nl: "Technische details",
  ms: "Butiran teknikal",
};

export const TECHNICAL_DETAILS_SOURCE_TEXT = "Technical details";

export function technicalDetailsLabel(locale: SupportedLocale, sharedUiText: Readonly<Record<string, string>> = {}): string {
  return sharedUiText[TECHNICAL_DETAILS_SOURCE_TEXT] ?? TECHNICAL_DETAILS[locale] ?? TECHNICAL_DETAILS.en;
}
