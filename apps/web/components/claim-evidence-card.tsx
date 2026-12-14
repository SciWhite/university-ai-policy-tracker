import { quoteKey } from "@/lib/evidence-dedup";
import type {
  ClaimEvidence,
  ClaimReviewState,
  PolicyClaim,
} from "@uapt/shared";
import {
  DEFAULT_LOCALE,
  getLocaleLabel,
  getUiString,
  isSupportedLocale,
  type SupportedLocale,
} from "@/lib/i18n";
import { MetaLabel } from "@/components/meta-label";
import { StateLabel } from "@/components/state-label";
import { getSourceDomain } from "@/lib/analytics-events";
import { formatSnapshotHash } from "@/lib/snapshot-hash";
import { DisplayDates } from "@/components/display-dates";
import { countEvidenceSupport, evidenceSupportLabel, formatEvidenceSupport, technicalDetailsLabel } from "@/lib/evidence-support";
import { translateSurfaceText } from "@/lib/surface-localization";
import { translatePolicyReferenceUi } from "@/lib/policy-reference-ui";
import { policyV6AgentReviewLabel } from "@/lib/policy-v6-review";

import { PolicyBidiText } from "@/components/policy-bidi-text";

interface ClaimEvidenceCardProps {
  claim: PolicyClaim;
  entitySlug?: string;
  id?: string;
  locale?: SupportedLocale;
  /** Show how much quoted evidence backs the claim (replaces the old confidence percentage). */
  showEvidenceSupport?: boolean;
  compact?: boolean;
  scopeNote?: string;
  sharedUiText?: Readonly<Record<string, string>>;
}

const reviewNotes: Partial<Record<ClaimReviewState, string>> = {
  machine_candidate:
    "Machine candidates are source-backed records awaiting review and are not final policy conclusions.",
  needs_review:
    "This claim is held for review because the evidence or classification needs another pass.",
  rejected:
    "This claim is retained for audit context and should not be treated as a public conclusion.",
};

export function ClaimEvidenceCard({
  claim,
  entitySlug,
  id,
  locale = DEFAULT_LOCALE,
  showEvidenceSupport = true,
  compact = false,
  scopeNote,
  sharedUiText = {},
}: ClaimEvidenceCardProps) {
  const ui = (source: string, fallback = source) => sharedUiText[source] ?? fallback;
  return (
    <article
      className={`claim-evidence-card${compact ? " claim-evidence-card--compact" : ""}`}
      data-review-state={claim.reviewState}
      id={id}
    >
      <header className="claim-evidence-card__header">
        <div>
          {!compact ? (
            <p className="claim-evidence-card__type">
              {translatePolicyReferenceUi(formatClaimType(claim.claimType), locale)}
            </p>
          ) : null}
          <h3 data-quote-key={quoteKey(claim.claimText)}>{claim.claimText}</h3>
        </div>
        <div className="claim-evidence-card__status">
          {compact ? (
            <span className="policy-v6-review">
              {ui("Reviewed", policyV6AgentReviewLabel(locale))}
            </span>
          ) : (
            <StateLabel locale={locale} reviewState={claim.reviewState} />
          )}
          {showEvidenceSupport ? (
            <MetaLabel label={evidenceSupportLabel(locale, sharedUiText)}>
              <span data-evidence-support={`${claim.evidence.length}`}>
                {formatEvidenceSupport(countEvidenceSupport(claim.evidence), locale)}
              </span>
            </MetaLabel>
          ) : null}
        </div>
      </header>

      {scopeNote ? <p className="claim-state-note" data-i18n="preserve" lang="en">{locale === "zh" ? "适用范围（英文原记录）" : "Scope"}: {scopeNote}</p> : null}

      {!compact && claim.claimValue ? (
        <p className="claim-value">
          {translateSurfaceText("Normalized value", locale)}: {claim.claimValue}
        </p>
      ) : null}

      {reviewNotes[claim.reviewState] ? (
        <p className="claim-state-note">
          {translateSurfaceText(reviewNotes[claim.reviewState] ?? "", locale)}
        </p>
      ) : null}

      <DisplayDates
        dates={{ checkedAt: claim.lastCheckedAt, changedAt: claim.lastChangedAt }}
        kinds={["checked", "changed"]}
        locale={locale}
        sharedUiText={sharedUiText}
      />

      <div className="evidence-stack">
        {claim.evidence.map((evidence, index) => (
          <EvidenceBlock
            evidence={evidence}
            entitySlug={entitySlug}
            index={index}
            key={`${evidence.sourceUrl}:${evidence.sourceSnapshotHash}:${index}`}
            locale={locale}
            compact={compact}
            sharedUiText={sharedUiText}
          />
        ))}
      </div>
    </article>
  );
}

function EvidenceBlock({
  evidence,
  entitySlug,
  index,
  locale,
  compact = false,
  sharedUiText = {},
}: {
  evidence: ClaimEvidence;
  entitySlug?: string;
  index: number;
  locale: SupportedLocale;
  compact?: boolean;
  sharedUiText?: Readonly<Record<string, string>>;
}) {
  const ui = (source: string, fallback = source) => sharedUiText[source] ?? fallback;
  return (
    <section className="evidence-block">
      <div className="evidence-block__heading">
        <p>{ui("Original evidence", getUiString("originalEvidence", locale))}</p>
        <span>
          {ui("Evidence", translateSurfaceText("Evidence", locale))} {index + 1}
        </span>
      </div>

      <blockquote className="evidence-snippet" dir="auto" lang={evidence.sourceLanguage} data-quote-key={quoteKey(evidence.evidenceSnippet)}>
        <PolicyBidiText text={evidence.evidenceSnippet} />
        <footer>
          {ui("Source", translateSurfaceText("Source", locale))}:{" "}
          <a
            data-analytics-entity-slug={entitySlug}
            data-analytics-event="official_source_click"
            data-analytics-source-domain={getSourceDomain(evidence.sourceUrl)}
            href={evidence.sourceUrl}
          >
            {evidence.attribution.citationTitle}
          </a>
        </footer>
      </blockquote>

      {evidence.evidenceSnippetDisplay ? (
        <div className="localized-evidence">
          <p>
            {getUiString("localizedDisplayOnly", locale)}
          </p>
          <p>{evidence.evidenceSnippetDisplay}</p>
        </div>
      ) : null}

      {!compact ? (
        <dl className="claim-metadata-grid">
          <div>
            <dt>{getUiString("sourceLanguage", locale)}</dt>
            <dd>{formatSourceLanguage(evidence.sourceLanguage, locale)}</dd>
          </div>
        </dl>
      ) : null}

      <DisplayDates
        dates={{ fetchedAt: evidence.retrievedAt }}
        kinds={["fetched"]}
        locale={locale}
        sharedUiText={sharedUiText}
      />

      <details className="technical-details" data-technical-details>
        <summary>{technicalDetailsLabel(locale, sharedUiText)}</summary>
        <dl className="claim-metadata-grid">
          <div>
            <dt>{getUiString("snapshotHash", locale)}</dt>
            <dd className="hash-value" title={evidence.sourceSnapshotHash}>
              {formatSnapshotHash(evidence.sourceSnapshotHash)}
            </dd>
          </div>
          {evidence.snippetLocation ? (
            <div>
              <dt>{ui("Evidence locator", translateSurfaceText("Evidence locator", locale))}</dt>
              <dd data-i18n="preserve">{evidence.snippetLocation}</dd>
            </div>
          ) : null}
        </dl>
      </details>
    </section>
  );
}

export function formatClaimType(value: string): string {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatSourceLanguage(
  value: string | undefined,
  locale: SupportedLocale,
): string {
  if (!value) return translateSurfaceText("Unknown", locale);

  const normalized = value.toLowerCase().split("-")[0];
  if (!isSupportedLocale(normalized)) return value;

  return `${getLocaleLabel(normalized)} (${value})`;
}
