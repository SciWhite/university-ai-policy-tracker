import {test}from'node:test';import assert from'node:assert/strict';import {readFile}from'node:fs/promises';
import {getPolicyV6Data}from'../apps/web/lib/policy-v6';
process.env.UAPT_V6_PUBLISHED_PAGES='1';process.env.NEXT_PUBLIC_UAPT_V6_PUBLISHED_PAGES='1';process.env.UAPT_DISABLE_INTERNAL_FETCH='1';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
const slug='harvard-university';
test('Harvard procedures come from the published supplement facts, verbatim and in their groups',async()=>{
 const data=await getPolicyV6Data('en',slug),g=data.studentActions!;
 assert(g,'the Harvard guide passes the projection validator');
 assert.deepEqual(g.procedures,{investigation:['harvard-fact-01','harvard-fact-04','harvard-fact-06','harvard-fact-13'],outcomes:['harvard-fact-09','harvard-fact-14'],appeal:['harvard-fact-12']});
 const facts:any[]=(await read('apps/web/lib/policy-v6-procedure-supplements.json'))[slug];
 assert.equal(facts.length,7);
 for(const fact of facts){
  const row=g.claims[fact.id];assert(row,fact.id);
  assert.equal(row.basisObjectType,'published_supplement');assert.equal(row.text,fact.statement);assert.equal(row.summaryZh,fact.localSummary.zh);
  assert.deepEqual(row.evidence.map(e=>[e.quote,e.url,e.hash]),fact.evidence.map((e:any)=>[e.quote,e.sourceUrl,e.sourceSnapshotHash]));
 }
 const deadline=g.claims['harvard-fact-06'].deadline!;
 assert(facts.find(f=>f.id==='harvard-fact-06').evidence[0].quote.includes(deadline.quote));
 assert.match(deadline.en,/ordinarily/);assert.match(deadline.en,/business or calendar days/);
});
