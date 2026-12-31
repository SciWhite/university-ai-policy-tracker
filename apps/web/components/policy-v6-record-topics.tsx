import {policyV6ScopeLabel,policyV6EvidenceLabel} from "@/lib/policy-v6-evidence-labels";
import { hasTopicEvidence } from "@/lib/policy-v6-visibility";
import React from "react";
import { PolicyV6TopicEvidence } from "./policy-v6-topic-evidence";
import type { PolicyV6Data, LabTopic } from "@/lib/policy-v6";
import { policyV6RecordCopy } from "@/lib/policy-v6-record-copy";
import { checkDateMissingLabel, displayDateLabel, formatDisplayDate } from "@/lib/display-dates";
import { technicalDetailsLabel } from "@/lib/evidence-support";
import { policyV6Copy } from "@/lib/policy-v6-copy";
import { policyV6StatusTone } from "@/lib/policy-v6-status";
import { PolicyV6TopicControls } from "./policy-v6";

/** SSR evidence stays available to anchors, printing and readers without JavaScript. */
export function PolicyV6RecordTopics({
  data,
  additionalOnly = false,
  readingLayout = true,
  sharedUiText = {},
}: {
  data: PolicyV6Data;
  additionalOnly?: boolean;
  readingLayout?: boolean;
  sharedUiText?: Readonly<Record<string, string>>;
}) {
  const school = data.schools.find((s) => s.slug === data.currentSlug);
  if (!school) return null;
  const topics = additionalOnly ? [] : school.topics.filter(hasTopicEvidence);
  const additional = school.additionalTopics.filter(hasTopicEvidence);
  if (!topics.length && !additional.length) return null;
  const basisFingerprint = school.fingerprint;
  const baseCopy = policyV6RecordCopy(data.locale), baseUi = policyV6Copy(data.locale);
  const copy = Object.fromEntries(Object.entries(baseCopy).map(([key, value]) => [key, sharedUiText[value] ?? value])) as typeof baseCopy;
  const ui = Object.fromEntries(Object.entries(baseUi).map(([key, value]) => [key, sharedUiText[value] ?? value])) as typeof baseUi;
  function card(topic: LabTopic) {
    const readthrough=data.studentActions?.topics?.[topic.key];
    const zh=data.readingLocale?.startsWith('zh') ?? data.locale==='zh';
    return (
      <article
        className="student-snapshot-card"
        id={`snapshot-${topic.key}`}
        data-snapshot-dimension={topic.key}
        data-topic-basis={topic.basisKind}
        data-snapshot-status={topic.status}
        key={topic.key}
      >
        <div className="student-snapshot-card__summary">
          <div className="student-snapshot-card__content">
            <h3 lang={data.readingLocale ?? data.locale}>{sharedUiText[topic.title] ?? topic.title}</h3>
            <p
              className="student-snapshot-card__status"
              data-policy-tone={policyV6StatusTone(topic.status, data.currentSlug)}
            >
              {topic.statusLabel}
            </p>
            <p
              className="student-snapshot-card__sentence"
              data-i18n="preserve"
              lang={readthrough&&zh?(data.readingLocale??'zh'):topic.summaryLanguage ?? 'en'}
            >
              {readthrough?(zh?readthrough.zh:readthrough.en):topic.summary}
            </p>
          </div>
        </div>
        <PolicyV6TopicControls
          dimensionKey={topic.key}
          scopeDetail={readthrough?<><p lang={zh&&/[\u3400-\u9fff]/.test(readthrough.meaningZh)?'zh':'en'}>{zh?readthrough.meaningZh:readthrough.meaningEn}</p><p lang="en" data-i18n="preserve">{readthrough.en}</p></>:topic.scope?.trim()?<p lang={zh&&/[\u3400-\u9fff]/.test(topic.scope)?'zh':'en'} data-i18n="preserve">{topic.scope}</p>:undefined}
            originalEvidence={readingLayout ? <PolicyV6TopicEvidence topic={topic} locale={data.locale} sharedUiText={sharedUiText} /> :
            <div className="student-snapshot-card__evidence">
              {topic.claims.length ? (
                topic.claims.map((claim) => (
                  <article className="student-evidence" key={claim.id}>
                    <h4 data-i18n="preserve" lang="en">
                      {claim.text}
                    </h4>
                    <small data-date-kind={claim.basisObjectType === "source" ? "fetched" : "checked"}>
                      {claim.basisObjectType === "source" ? displayDateLabel("fetched", data.locale, sharedUiText) : displayDateLabel("checked", data.locale, sharedUiText)}:{" "}
                      {claim.basisObjectType === "source" ? [...new Set(claim.evidence.map(e=>formatDisplayDate(e.retrievedAt)).filter(Boolean))].join(", ") || policyV6EvidenceLabel("date_unrecorded",data.locale) : formatDisplayDate(claim.checkedAt) ?? checkDateMissingLabel(data.locale, sharedUiText)}
                    </small>
                    <details className="technical-details" data-technical-details>
                      <summary>{technicalDetailsLabel(data.locale, sharedUiText)}</summary>
                      <p className="hash-value">{claim.id}</p>
                    </details>
                    {claim.evidence.map((e, i) => (
                      <blockquote
                        className="student-evidence__quote"
                        key={`${e.url}:${i}`}
                      >
                        <p data-i18n="preserve" lang={e.language}>
                          {e.quote}
                        </p>
                        <footer>
                          <a
                            href={e.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {e.title} ↗
                          </a>
                          {e.location ? (
                            <p data-i18n="preserve">{e.location}</p>
                          ) : null}
                          {e.retrievedAt ? (
                            <small>
                              {displayDateLabel("fetched", data.locale, sharedUiText)}: {formatDisplayDate(e.retrievedAt) ?? policyV6EvidenceLabel("date_unrecorded",data.locale)}
                            </small>
                          ) : null}
                        </footer>
                      </blockquote>
                    ))}
                  </article>
                ))
              ) : (
                <p data-evidence-gap="true">{topic.evidenceGap ?? ui.gap}</p>
              )}
            </div>
          }
        />
      </article>
    );
  }
  return (
    <section
      className="student-policy student-policy--compact policy-v6-record-topics"
      aria-labelledby={
        !topics.length ? "v6-additional-title" : "student-policy-heading"
      }
    >
      {topics.length ? (
        <>
          <h2 id="student-policy-heading">{copy.topics}</h2>
          <div className="student-policy__grid">{topics.map(card)}</div>
        </>
      ) : null}
      {/* Native fragment navigation may open this uncontrolled disclosure before hydration. */}
      {additional.length ? <details suppressHydrationWarning className="policy-v6-additional" id="v6-additional-topics">
        <summary id="v6-additional-title">{copy.more}</summary>
        <div className="student-policy__grid">
          {additional.map(card)}
        </div>
      </details> : null}
    </section>
  );
}
