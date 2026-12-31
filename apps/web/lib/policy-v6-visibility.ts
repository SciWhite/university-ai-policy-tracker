import type { LabTopic, PolicyV6Data } from "./policy-v6";
import type { V6StudentGuideView } from "./policy-v6-student-actions";

// Presentation only. Evidence identity and snapshot validation stay in the loaders.
function hasCitation({ quote, url }: { quote: string; url: string }) {
  return Boolean(quote.trim()) && /^https?:\/\//i.test(url);
}

export function hasTopicEvidence(topic: LabTopic) {
  return topic.claims.some(claim => claim.evidence.some(hasCitation));
}

export function visibleProcedures(guide?: V6StudentGuideView) {
  if (!guide) return [];
  return (["investigation", "outcomes", "appeal"] as const)
    .map((key, index) => ({
      key, index,
      ids: guide.procedures[key].filter(id => guide.claims[id]?.evidence.some(hasCitation)),
    }))
    .filter(group => group.ids.length > 0);
}

export function v6Sections(data: PolicyV6Data, claimCount: number) {
  const school = data.schools.find(s => s.slug === data.currentSlug);
  const guide = data.studentActionsPilot ? data.studentActions : undefined;
  return {
    topics: school ? [...school.topics, ...school.additionalTopics].filter(hasTopicEvidence).map(topic => topic.key) : [],
    concerns: visibleProcedures(guide).length > 0,
    checklist: Boolean(guide || (data.studentActionsPilot && school?.topics.some(t => t.key === "coursework" && hasTopicEvidence(t)))),
    claims: claimCount > 0,
    faq: true,
    generalRules: false,
  };
}
