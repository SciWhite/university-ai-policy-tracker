import type { LocalV6Bundle } from "./policy-v6-bundle";

// Explicitly checked local drafts only. A new evidence bundle needs a new decision.
export const generalRulesDrafts: Readonly<Record<string, string>> = {
  "imam-abdulrahman-bin-faisal-university-iau": "758fc84d5b6b7ce4db6bdb12538b521edd62efc0b4dfd528c21d2fc431d3c59d",
  "university-of-mumbai": "37ca38e59e022a82b39b303162fead8a6c30ac17d8a98e1a6be47befe35615ea",
  "sharif-university-of-technology": "25d7a58cdcc6b0b126d1990a819022aceb7ed50c743de648d1f8272a23fbb615"
};

export function isGeneralRulesPreview(view: LocalV6Bundle) {
  return process.env.NODE_ENV === "development" && view.candidateOnly === true &&
    !view.publication && !view.publicationApproved &&
    generalRulesDrafts[view.school.slug] === view.sourceBundleSha256;
}
