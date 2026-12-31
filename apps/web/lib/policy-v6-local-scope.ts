import type { LocalV6Bundle } from "./policy-v6-bundle";

export function hasGeneralRulesNotice(view?: LocalV6Bundle) {
  return view?.policyScope?.kind === "no_public_ai_policy_found" &&
    /^[a-f0-9]{64}$/.test(view.sourceBundleSha256) &&
    view.policyScope.sourceBundleSha256 === view.sourceBundleSha256 &&
    view.school.fingerprint === view.sourceBundleSha256;
}

export function isSelectedGeneralRulesDraft(view?: LocalV6Bundle) {
  return process.env.NODE_ENV === "development" && view?.candidateOnly === true &&
    !view.publication && !view.publicationApproved && hasGeneralRulesNotice(view);
}
