import {editorialContentHash} from './policy-v6-presentation-evidence';
import {assertPolicyScopeBinding} from './policy-v6-local-scope';
export {editorialContentHash} from './policy-v6-presentation-evidence';
import {getLocalV6StudentActions, type LocalV6Bundle} from './policy-v6-bundle';
import {V6_REQUIRED_TOPIC_KEYS} from './policy-v6-completeness';

export interface V6EditorialProjection {
  schemaVersion: 'uapt-v6-editorial-projection-v1';
  canonicalRecordSha256: string;
  contentSha256: string;
  reviewState: 'pending_independent_presentation_review' | 'accepted_presentation';
  acceptance?: {
    contentSha256: string;
    reviewer: string;
    reviewedAt: string;
    scope: 'presentation_only';
  };
  researchApprovalGranted: false;
  publicationApprovalGranted: false;
}

/** Local inspection of a proposal never supplies independent presentation acceptance. */
export function validateV6EditorialProjection(view: LocalV6Bundle) {
  assertPolicyScopeBinding(view);
  const projection = view.editorialProjection;
  if (!projection) throw Error('Student guide lacks editorial evidence/review binding');
  if (projection.schemaVersion !== 'uapt-v6-editorial-projection-v1' ||
      projection.canonicalRecordSha256 !== view.school.fingerprint ||
      projection.contentSha256 !== editorialContentHash(view) ||
      projection.researchApprovalGranted !== false ||
      projection.publicationApprovalGranted !== false ||
      !getLocalV6StudentActions(view)) {
    throw Error('Editorial projection identity/evidence drift');
  }
  const topics = [...view.school.topics, ...view.school.additionalTopics];
  if (V6_REQUIRED_TOPIC_KEYS.some(key => !topics.some(topic => topic.key === key)) ||
      new Set(topics.map(topic => topic.key)).size !== topics.length || topics.some(topic =>
    !view.topicSummaries?.[topic.key]?.en ||
    !/[\u3400-\u9fff]/.test(view.topicSummaries?.[topic.key]?.zh ?? ''))) {
    throw Error('Nine bilingual editorial summaries required');
  }
  const guide = view.studentActions!;
  if (!guide.do.length || !guide.dont.length) throw Error('Bound Do/Don’t content missing');
  if (projection.reviewState === 'pending_independent_presentation_review') {
    if (view.candidateOnly !== true || view.publicationApproved !== false || projection.acceptance) {
      throw Error('Unaccepted presentation entered release');
    }
  } else if (projection.reviewState === 'accepted_presentation') {
    const receipt = projection.acceptance;
    if (!receipt || receipt.contentSha256 !== projection.contentSha256 || !receipt.reviewer ||
        !Number.isFinite(Date.parse(receipt.reviewedAt)) || receipt.scope !== 'presentation_only') {
      throw Error('Missing independent exact-content presentation acceptance');
    }
  } else {
    throw Error('Unknown editorial review state');
  }
}
