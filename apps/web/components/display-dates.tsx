import React from "react";
import type { SupportedLocale } from "@/lib/i18n";
import { displayDateEntries, type DisplayDateInput, type DisplayDateKind } from "@/lib/display-dates";

/** The one way a record's dates are shown: labelled by kind, in a fixed order, as YYYY-MM-DD. */
export function DisplayDates({
  dates,
  locale,
  sharedUiText,
  kinds,
  showMissingCheck = true,
  className,
}: {
  dates: DisplayDateInput;
  locale: SupportedLocale;
  sharedUiText?: Readonly<Record<string, string>>;
  kinds?: readonly DisplayDateKind[];
  showMissingCheck?: boolean;
  className?: string;
}) {
  const entries = displayDateEntries(dates, locale, { sharedUiText, kinds, showMissingCheck });
  if (!entries.length) return null;
  return (
    <dl className={`claim-metadata-grid display-dates${className ? ` ${className}` : ""}`}>
      {entries.map((entry) => (
        <div key={entry.kind} data-date-kind={entry.kind} {...(entry.missing ? { "data-date-missing": "true" } : {})}>
          <dt>{entry.label}</dt>
          <dd>{entry.dateTime ? <time dateTime={entry.dateTime}>{entry.text}</time> : entry.text}</dd>
        </div>
      ))}
    </dl>
  );
}
