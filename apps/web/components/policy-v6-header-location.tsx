import React from "react";
import type { SupportedLocale } from "@/lib/i18n";
import { checkDateMissingLabel, displayDateLabel, formatDisplayDate } from "@/lib/display-dates";

/** The check date and the change date are separate facts: neither stands in for the other. */
export function PolicyV6HeaderLocation({
  region,
  country,
  checkedAt,
  changedAt,
  locale,
  sharedUiText = {},
}: {
  region: string;
  country: string;
  checkedAt?: string;
  changedAt?: string;
  locale: SupportedLocale;
  sharedUiText?: Readonly<Record<string, string>>;
}) {
  const checked = formatDisplayDate(checkedAt);
  const changed = formatDisplayDate(changedAt);
  return (
    <span className="policy-v6-headerLocation">
      <span data-i18n="preserve">{region}, {country}</span>{" "}
      <span className="policy-v6-headerDate" data-date-kind="checked" {...(checked ? {} : { "data-date-missing": "true" })}>
        {checked ? (
          <>
            {displayDateLabel("checked", locale, sharedUiText)} <time dateTime={checked}>{checked}</time>
          </>
        ) : (
          checkDateMissingLabel(locale, sharedUiText)
        )}
      </span>
      {changed ? (
        <>
          {" "}
          <span className="policy-v6-headerDate" data-date-kind="changed">
            {displayDateLabel("changed", locale, sharedUiText)} <time dateTime={changed}>{changed}</time>
          </span>
        </>
      ) : null}
    </span>
  );
}
