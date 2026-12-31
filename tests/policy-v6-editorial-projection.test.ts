import {assertPolicyScopeBinding} from '../apps/web/lib/policy-v6-local-scope';
import {v6CompletenessContentHash} from '../apps/web/lib/policy-v6-completeness';
import {acceptedPresentationEvidence, presentationEvidenceHash} from '../apps/web/lib/policy-v6-presentation-evidence';
import test from'node:test';import assert from'node:assert/strict';import{createHash}from'node:crypto';import{readV6RecordCorrections}from'../apps/web/lib/v6-effective-records';import{editorialContentHash,validateV6EditorialProjection}from'../apps/web/lib/policy-v6-editorial-projection';import type{LocalV6Bundle}from'../apps/web/lib/policy-v6-bundle';
process.env.UAPT_V6_PUBLISHED_PAGES='1';const sha=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function fixture(){const r=readV6RecordCorrections()!.summaries[0],c=r.claims[0],keys=['coursework','exams','disclosure','privacy_data','approved_tools','research_publication','academic_integrity','teaching_guidance','security_procurement'];const summaries=Object.fromEntries(keys.map(k=>[k,{en:'Scoped original record, check conditions.',zh:'限域参考，核对具体条件。'}]));const topics=keys.map(key=>({key}));const v={candidateOnly:true,publicationApproved:false,school:{slug:r.entity.slug,name:r.entity.name,fingerprint:sha(r),topics:topics.slice(0,6),additionalTopics:topics.slice(6)},claims:r.claims,topicSummaries:summaries,topicScopes:summaries,studentActions:{slug:r.entity.slug,name:r.entity.name,schoolFingerprint:sha(r),recordSha256:sha(r.claims),claims:{[c.id!]:{id:c.id,text:c.claimText,evidence:c.evidence.map(e=>({quote:e.evidenceSnippet,url:e.sourceUrl,language:e.sourceLanguage??'und',hash:e.sourceSnapshotHash,location:e.snippetLocation??''}))}},do:[{en:'Check conditions',zh:'核对条件',kind:'site_advice',claimIds:[c.id]}],dont:[{en:'Do not generalise',zh:'不要扩用',kind:'site_advice',claimIds:[c.id]}],topics:Object.fromEntries(keys.map(k=>[k,{...summaries[k],meaningEn:'Scope',meaningZh:'适用范围'}])),procedures:{investigation:[],outcomes:[],appeal:[]}}}as unknown as LocalV6Bundle;v.editorialProjection={schemaVersion:'uapt-v6-editorial-projection-v1',canonicalRecordSha256:sha(r),contentSha256:editorialContentHash(v),reviewState:'pending_independent_presentation_review',researchApprovalGranted:false,publicationApprovalGranted:false};return v;}
test('pending editorial content is locally inspectable but cannot autoapprove itself for release',()=>{const v=fixture();assert.doesNotThrow(()=>validateV6EditorialProjection(v));for(const mutate of[(v:LocalV6Bundle)=>{v.candidateOnly=undefined},(v:LocalV6Bundle)=>{v.studentActions!.do[0].zh='悄悄改文案'},(v:LocalV6Bundle)=>{v.editorialProjection!.reviewState='accepted_presentation'},(v:LocalV6Bundle)=>{v.studentActions!.claims[Object.keys(v.studentActions!.claims)[0]].evidence[0].quote='forged'}]){const b=fixture();mutate(b);assert.throws(()=>validateV6EditorialProjection(b));}});

test('packet freezing refuses stale source and canonical hashes without rebinding a scope decision', () => {
  const view = fixture();
  const hash = view.school.fingerprint;
  view.sourceBundleSha256 = hash;
  const different = '0'.repeat(64);
  assert.doesNotThrow(() => assertPolicyScopeBinding(view, different));
  view.policyScope = {kind:'no_public_ai_policy_found',sourceBundleSha256:hash};
  assert.doesNotThrow(() => assertPolicyScopeBinding(view, hash));
  assert.throws(() => assertPolicyScopeBinding(view, different), /policyScope/);
  assert.equal(view.policyScope.sourceBundleSha256, hash);
  assert.throws(() => assertPolicyScopeBinding({...view,sourceBundleSha256:different}, hash), /policyScope/);
  assert.throws(() => assertPolicyScopeBinding({...view,school:{...view.school,fingerprint:different}}, hash), /policyScope/);
});

test('scope changes invalidate exact-content receipts while unmarked review hashes stay byte-compatible', () => {
  const view = fixture();
  view.sourceBundleSha256 = view.school.fingerprint;
  const {school, topicSummaries, topicScopes, studentActions} = view;
  const completeness = () => v6CompletenessContentHash({school,bundle:view});
  const original = sha({slug:school.slug,recordSha256:school.fingerprint,topicSummaries,topicScopes,studentActions});
  const originalCompleteness = sha({school,topicLabels:view.topicLabels,topicSummaries,topicScopes,studentActions});
  assert.equal(editorialContentHash(view), original);
  assert.equal(completeness(), originalCompleteness);
  view.policyScope = {kind:'no_public_ai_policy_found',sourceBundleSha256:view.sourceBundleSha256};
  assert.throws(() => validateV6EditorialProjection(view), /drift/);
  const marked = editorialContentHash(view);
  const markedCompleteness = completeness();
  assert.notEqual(marked, original);
  assert.notEqual(markedCompleteness, originalCompleteness);
  const receipt = {contentSha256:marked,scope:'presentation_only' as const,reviewer:'test fixture',reviewedAt:'2026-12-31T00:00:00Z'};
  delete view.candidateOnly;
  view.publication = {releaseId:'test',kind:'v6_presentation_integration'};
  view.editorialProjection = {...view.editorialProjection!,contentSha256:marked,reviewState:'accepted_presentation',acceptance:receipt};
  view.presentationEvidenceAcceptance = {...receipt,schemaVersion:'uapt-v6-presentation-evidence-acceptance-v1',canonicalRecordSha256:school.fingerprint,evidenceSha256:presentationEvidenceHash(view)};
  assert.equal(acceptedPresentationEvidence(view), true);
  assert.doesNotThrow(() => validateV6EditorialProjection(view));
  view.policyScope.sourceBundleSha256 = '0'.repeat(64);
  assert.throws(() => validateV6EditorialProjection(view), /policyScope/);
  assert.equal(acceptedPresentationEvidence(view), false);
  assert.notEqual(completeness(), markedCompleteness);
  delete view.policyScope;
  assert.equal(acceptedPresentationEvidence(view), false);
  assert.throws(() => validateV6EditorialProjection(view), /drift/);
  assert.equal(editorialContentHash(view), original);
});
