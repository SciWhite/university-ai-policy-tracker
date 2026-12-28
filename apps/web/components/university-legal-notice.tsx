import type { ReadingLocale } from "@/lib/language-catalog";
import { getPublicReadingUiText } from "@/lib/public-ui-translations";
import { universityLegalNotice as copy } from "@/lib/legal-copy";
import { DocumentLink as Link } from "./document-link";

/**
 * Ownership and removal note at the foot of every university page. The name and country stand on their
 * own line, so each sentence is one fixed string that all reading languages can translate.
 */
export async function UniversityLegalNotice({ name, country, readingLocale }: {
  name: string;
  country: string;
  readingLocale: ReadingLocale;
}) {
  const text = await getPublicReadingUiText(readingLocale, Object.values(copy));
  const t = (source: string) => text[source] ?? source;
  return (
    <aside className="university-legal-notice" aria-labelledby="university-legal-notice-title">
      <h2 id="university-legal-notice-title">{t(copy.title)}</h2>
      <p data-i18n="preserve"><strong>{name}</strong>{country ? ` · ${country}` : null}</p>
      <p>{t(copy.body)}</p>
      <p>
        <Link href="/terms#copyright">{t(copy.removal)}</Link>
        {" · "}
        <Link href="/privacy#regions">{t(copy.regions)}</Link>
      </p>
    </aside>
  );
}
