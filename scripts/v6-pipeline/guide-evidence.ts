import assert from 'node:assert/strict';
import type { LabTopic } from '../../apps/web/lib/policy-v6';
import type { StudentGuideClaim } from '../../apps/web/lib/policy-v6-student-actions';

/** Topic selection is for navigation only. Bind each action or procedure to its own evidence and scope. */
export function attachGuideEvidence(
  topic: LabTopic, groupId: string, original: StudentGuideClaim, evidence: LabTopic['claims'][number]['evidence'],
): StudentGuideClaim {
  const { scope, scopeZh } = original;
  assert.ok(scope?.trim() && scopeZh && /[㐀-鿿]/.test(scopeZh), original.id + ': missing bilingual guide scope');
  assert.ok(evidence.length && evidence.every(e => e.retrievedAt && /T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(e.retrievedAt) && Number.isFinite(Date.parse(e.retrievedAt))),
    original.id + ': missing evidence retrieval date');
  const checkedAt = evidence.map(e => e.retrievedAt!).reduce((a, b) => Date.parse(a) >= Date.parse(b) ? a : b);
  topic.claims.push({ id: groupId, text: original.text, scope, scopeZh, checkedAt, evidence });
  return { ...original, id: topic.key + ':' + groupId, basisObjectType: 'private_evidence',
    basisRef: { topicKey: topic.key, groupId } };
}
