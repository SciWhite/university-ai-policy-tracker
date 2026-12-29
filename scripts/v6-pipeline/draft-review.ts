import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { LocalV6Bundle } from '../../apps/web/lib/policy-v6-bundle';
import type { Batch } from './batch';

const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

// parseLocalV6Bundle and getLocalV6StudentActions require the legacy claim flag.
// Only this temporary loader input uses it. Never select, freeze or write this copy.
export function loaderCheckBytes(bytes: Buffer) {
  const draft: LocalV6Bundle = JSON.parse(bytes.toString());
  if (draft.school.snapshotStatus !== 'local_draft') return bytes;
  assert.ok(draft.candidateOnly && !draft.publication && draft.studentActions);
  assert.equal(draft.studentActions.recordSha256, hash(draft.claims));
  for (const claim of draft.claims) {
    assert.equal(claim.reviewState, 'needs_review');
    claim.reviewState = 'agent_reviewed';
  }
  draft.studentActions.recordSha256 = hash(draft.claims);
  return Buffer.from(JSON.stringify(draft));
}

// Previously generated none receipts must not let a new school skip S4 at assembly.
export function checkDraftReceipt(batch: Batch, receipt: {decision: string; reviewer: string}) {
  const number = Number(/^batch[-_]?(\d+)(?:[-_]|$)/i.exec(batch.batchId)?.[1]);
  if (batch.mode === 'add' && (!Number.isFinite(number) || number >= 28)) {
    assert.ok(batch.review?.mode === 'independent' && batch.review.reviewer?.trim(),
      'New schools require independent review and an actual reviewer (historical batch 26 excepted)');
  }
  if (batch.review?.mode === 'none') {
    assert.ok(batch.mode === 'add' && number === 26, 'Only historical batch 26 can use review.mode none');
    assert.equal(receipt.decision, 'not_reviewed');
    return;
  }
  assert.equal(receipt.decision, 'accepted');
  if (batch.review?.reviewer) assert.equal(receipt.reviewer, batch.review.reviewer.trim());
  assert.ok(receipt.reviewer.trim() && !/^(none\b|not_reviewed$)/i.test(receipt.reviewer.trim()));
}

// Only called on the fresh copy returned by acceptPresentationEvidence.
export function acceptDraftTools(view: LocalV6Bundle) {
  if (view.school.snapshotStatus !== 'local_draft') return;
  assert.equal(view.editorialProjection?.reviewState, 'accepted_presentation');
  view.school.snapshotStatus = 'local_reviewed_bundle_not_public_snapshot';
  for (const tool of view.tools) {
    const copy = view.toolDisplayCopy?.zh[tool.rawToolName];
    assert.ok(copy && copy.basisSha256 === hash(tool), 'Unbound Chinese tool display copy');
    assert.equal(tool.reviewState, 'needs_review');
    tool.reviewState = 'agent_reviewed';
    for (const item of tool.evidence) {
      assert.equal(item.reviewState, 'needs_review');
      item.reviewState = 'agent_reviewed';
    }
    copy.basisSha256 = hash(tool);
  }
}
