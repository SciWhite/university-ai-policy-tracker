import {policyV6ScopeLabel} from "@/lib/policy-v6-evidence-labels";
import React from "react";
import type { SupportedLocale } from "@/lib/i18n";
import type { ClaimGroup } from "@/lib/university-claims-organization";
import { formatClaimGroupCount } from "@/lib/university-claims-organization";
import { translatePolicyReferenceUi as translate } from "@/lib/policy-reference-ui";
import { policyV6DensityCopy } from "@/lib/policy-v6-density-copy";
import { policyV6Copy } from "@/lib/policy-v6-copy";
import { ClaimEvidenceCard } from "./claim-evidence-card";
import { PolicyV6ActionIcon, PolicyV6Popover } from "./policy-v6-popover";

/** All claims and evidence remain server-rendered, once, with their original anchors. */
export function PolicyV6ClaimGroups({
  groups,
  entitySlug,
  locale,
  claimScopes,
  groupIdPrefix = "claim-group",
  readingLayout = true,
  detailed = false,
  sharedUiText = {},
}: {
  groups: ClaimGroup[];
  entitySlug: string;
  locale: SupportedLocale;
  claimScopes?: Record<string, string>;
  groupIdPrefix?: string;
  readingLayout?: boolean;
  /** Full claim cards (type, value, evidence support, both dates), as on the record page the base tier replaces. */
  detailed?: boolean;
  sharedUiText?: Readonly<Record<string, string>>;
}) {
  const translateAccepted = (value: string) => sharedUiText[value] ?? value;
  const baseUi = policyV6DensityCopy(locale);
  const ui = { ...baseUi, allTools: translateAccepted(baseUi.allTools), fewerTools: translateAccepted(baseUi.fewerTools), viewClaims: translateAccepted(baseUi.viewClaims), allSources: translateAccepted(baseUi.allSources), fewerSources: translateAccepted(baseUi.fewerSources), checked: translateAccepted(baseUi.checked) };
  const groupTitle = (key: string, title: string) =>
    readingLayout && locale === "en" && key === "ai_tool_treatment"
      ? translateAccepted("AI tool use") : translateAccepted(translate(title, locale));
  const claimCount = (count: number) => {
    const source = formatClaimGroupCount(count);
    if (sharedUiText[source]) return sharedUiText[source];
    const phrase = sharedUiText["reviewed claims"];
    return phrase ? `${count} ${phrase}` : translateAccepted(translate(source, locale));
  };
  return (
    <div className="policy-v6-claimGroups">
      {groups.map((group) => (
        <PolicyV6Popover
          key={group.key}
          id={`${groupIdPrefix}-${group.key}`}
          label={
            <>
              <PolicyV6ActionIcon kind="document" />
              <span className="policy-v6-categoryText">
                <strong>{groupTitle(group.key, group.title)}</strong>
                <small>
                  {claimCount(group.claims.length)}
                </small>
              </span>
              <span className="policy-v6-categoryAction">
                {ui.viewClaims} ↗
              </span>
            </>
          }
          title={
            <>
              {groupTitle(group.key, group.title)}{" "}
              <small>
                {claimCount(group.claims.length)}
              </small>
            </>
          }
          closeLabel={translateAccepted(policyV6Copy(locale).close)}
          triggerClassName="policy-v6-categoryCard"
          className="policy-v6-claimPanel"
          reader={readingLayout}
          mobileReading={readingLayout}
          width={1040}
          align="content"
        >
          <div className="policy-v6-claimGrid">
            {group.claims.map((claim) => (
              <ClaimEvidenceCard
                key={claim.id ?? claim.claimText}
                claim={claim}
                entitySlug={entitySlug}
                locale={locale}
                id={claim.id ? `claim-${claim.id}` : undefined}
                showEvidenceSupport={detailed}
                compact={!detailed}
                scopeNote={claim.id && claimScopes?.[claim.id] ? policyV6ScopeLabel(claimScopes[claim.id],locale) : undefined}
                sharedUiText={sharedUiText}
              />
            ))}
          </div>
        </PolicyV6Popover>
      ))}
    </div>
  );
}
