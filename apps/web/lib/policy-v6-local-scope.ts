import type { LocalV6Bundle } from "./policy-v6-bundle";

export function hasGeneralRulesNotice(view?: LocalV6Bundle) {
  return view?.policyScope?.kind === "no_public_ai_policy_found" &&
    /^[a-f0-9]{64}$/.test(view.sourceBundleSha256) &&
    view.policyScope.sourceBundleSha256 === view.sourceBundleSha256 &&
    view.school.fingerprint === view.sourceBundleSha256;
}

// Freezing replaces the draft fingerprint with the canonical public record hash.
// That change must never silently carry over (or hide) an earlier decision.
export function assertPolicyScopeBinding(view: LocalV6Bundle, targetHash = view.sourceBundleSha256) {
  if (view.policyScope !== undefined && (!hasGeneralRulesNotice(view) || targetHash !== view.sourceBundleSha256)) {
    throw new Error(`${view.school.slug}: policyScope does not match the source or target hash. Review the scope again before freezing.`);
  }
}

export function isSelectedGeneralRulesDraft(view?: LocalV6Bundle) {
  return process.env.NODE_ENV === "development" && view?.candidateOnly === true &&
    !view.publication && !view.publicationApproved && hasGeneralRulesNotice(view);
}
