import type { SupportedLocale } from "./i18n";

/**
 * The four dates a public record can carry. They mean different things and are
 * never substituted for one another:
 * - fetched: when a source copy was retrieved (evidence.retrievedAt)
 * - checked: when the claim or record was last checked against its sources
 * - changed: when the claim or record last changed
 * - published: when the release that carries it was published
 *
 * A missing check date is shown as missing. It is never filled from the fetch date.
 */
export type DisplayDateKind = "checked" | "changed" | "fetched" | "published";

export const DISPLAY_DATE_ORDER: readonly DisplayDateKind[] = ["checked", "changed", "fetched", "published"];

type Localized = Readonly<Record<SupportedLocale, string>>;

/** English source strings double as keys into a page's shared UI translations. */
export const DISPLAY_DATE_SOURCE_TEXT = {
  checked: "Last checked",
  changed: "Last changed",
  fetched: "Source retrieved",
  published: "Published",
  checkMissing: "Check date not recorded",
} as const satisfies Record<DisplayDateKind | "checkMissing", string>;

const LABELS: Record<DisplayDateKind | "checkMissing", Localized> = {
  checked: { en: "Last checked", zh: "最近核对", fr: "Dernière vérification", pl: "Ostatnio sprawdzono", es: "Última comprobación", nl: "Laatst gecontroleerd", ms: "Terakhir disemak" },
  changed: { en: "Last changed", zh: "最近变更", fr: "Dernière modification", pl: "Ostatnia zmiana", es: "Último cambio", nl: "Laatst gewijzigd", ms: "Terakhir berubah" },
  fetched: { en: "Source retrieved", zh: "来源采集日期", fr: "Source récupérée", pl: "Źródło pobrano", es: "Fuente obtenida", nl: "Bron opgehaald", ms: "Sumber diambil" },
  published: { en: "Published", zh: "发布日期", fr: "Publié", pl: "Opublikowano", es: "Publicado", nl: "Gepubliceerd", ms: "Diterbitkan" },
  checkMissing: { en: "Check date not recorded", zh: "核对日期暂缺", fr: "Date de vérification non enregistrée", pl: "Brak daty sprawdzenia", es: "Fecha de comprobación no registrada", nl: "Controledatum niet vastgelegd", ms: "Tarikh semakan tiada" },
};

type SharedUiText = Readonly<Record<string, string>>;

function localized(key: keyof typeof LABELS, locale: SupportedLocale, sharedUiText: SharedUiText = {}): string {
  return sharedUiText[DISPLAY_DATE_SOURCE_TEXT[key]] ?? LABELS[key][locale] ?? LABELS[key].en;
}

export function displayDateLabel(kind: DisplayDateKind, locale: SupportedLocale, sharedUiText?: SharedUiText): string {
  return localized(kind, locale, sharedUiText);
}

export function checkDateMissingLabel(locale: SupportedLocale, sharedUiText?: SharedUiText): string {
  return localized("checkMissing", locale, sharedUiText);
}

/** One date format everywhere: the UTC calendar day, YYYY-MM-DD. Undefined for a missing or unreadable value. */
export function formatDisplayDate(value: string | undefined | null): string | undefined {
  if (!value) return undefined;
  const time = Date.parse(value);
  if (Number.isNaN(time)) return undefined;
  return new Date(time).toISOString().slice(0, 10);
}

export interface DisplayDateInput {
  checkedAt?: string | null;
  changedAt?: string | null;
  fetchedAt?: string | null;
  publishedAt?: string | null;
}

export interface DisplayDateEntry {
  kind: DisplayDateKind;
  label: string;
  /** The formatted day, or the missing-check text when missing is true. */
  text: string;
  /** Machine-readable day for a <time> element; absent when missing. */
  dateTime?: string;
  missing: boolean;
}

const INPUT_KEY: Record<DisplayDateKind, keyof DisplayDateInput> = {
  checked: "checkedAt",
  changed: "changedAt",
  fetched: "fetchedAt",
  published: "publishedAt",
};

/**
 * The dates to show, in a fixed order. A check date is always shown when showMissingCheck
 * is true (the default), as "Check date not recorded" when the record has none.
 * Other kinds appear only when present. No kind is ever filled from another.
 */
export function displayDateEntries(
  input: DisplayDateInput,
  locale: SupportedLocale,
  options: { sharedUiText?: SharedUiText; kinds?: readonly DisplayDateKind[]; showMissingCheck?: boolean } = {},
): DisplayDateEntry[] {
  const { sharedUiText, kinds = DISPLAY_DATE_ORDER, showMissingCheck = true } = options;
  const entries: DisplayDateEntry[] = [];
  for (const kind of DISPLAY_DATE_ORDER) {
    if (!kinds.includes(kind)) continue;
    const day = formatDisplayDate(input[INPUT_KEY[kind]]);
    if (day) {
      entries.push({ kind, label: displayDateLabel(kind, locale, sharedUiText), text: day, dateTime: day, missing: false });
    } else if (kind === "checked" && showMissingCheck) {
      entries.push({ kind, label: displayDateLabel(kind, locale, sharedUiText), text: checkDateMissingLabel(locale, sharedUiText), missing: true });
    }
  }
  return entries;
}
