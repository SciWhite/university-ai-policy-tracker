import React from 'react';
import type {PolicyClaim} from '@uapt/shared';
import type {LocalV6Bundle} from '@/lib/policy-v6-bundle';
import type {SupportedLocale} from '@/lib/i18n';
import {readContentJson} from '@/lib/content-runtime';

type GuideMapping={topics:Record<string,string[]>;submissionClaimIds:string[];submissionPermissionGap?:boolean};
type PublishedMapping=GuideMapping&{recordSha256:string};
function resolvePublicClaimGuideMapping(view:LocalV6Bundle):GuideMapping|undefined{
 if(view.publicReferenceGuide)return view.publicReferenceGuide;
 if(!view.publication && view.localReferenceGuide)return view.localReferenceGuide;
 const publishedMapping=readContentJson<{universities:Record<string,PublishedMapping>}>('data/public-v6-claim-reference-map.json').universities[view.school.slug];
 return publishedMapping?.recordSha256 === view.school.fingerprint ? publishedMapping : undefined;
}
export function hasPolicyV6PublicClaimGuide(view:LocalV6Bundle):boolean{
 return Boolean(resolvePublicClaimGuideMapping(view));
}
/** Navigation over published Claims. No new advice, translation or snapshot approval. */
export function PolicyV6PublicClaimGuide({view,locale,sharedUiText={},faq=false}:{view:LocalV6Bundle;locale:SupportedLocale;sharedUiText?:Readonly<Record<string,string>>;faq?:boolean}) {
 const mapping=resolvePublicClaimGuideMapping(view);
 if(!mapping)return null;
 const zh=locale==='zh';
 const labels:Record<string,[string,string]>={exams:['What assessment evidence is retained?','保留了哪些考试与考核依据？'],academic_integrity:['What integrity guidance is recorded?','有哪些学术诚信指引？'],permission_hierarchy:['Who sets assessment permission?','考核许可由谁规定？'],tool_eligibility:['Does tool access confer assessment permission?','工具可用是否等于考核许可？'],accountability:['What responsibility is recorded?','有哪些责任要求？'],coursework:['What published guidance covers coursework and integrity?','作业与学术诚信有哪些已公开指引？'],disclosure:['What does the published record say about disclosure?','已公开记录如何说明 AI 使用披露？'],privacy_data:['What data restrictions are recorded?','有哪些已记录的数据限制？'],approved_tools:['Which AI services appear in published Claims?','公开条款提到了哪些 AI 服务？'],research_publication:['What research guidance is recorded?','有哪些已记录的研究指引？'],teaching_guidance:['What teaching guidance is recorded?','有哪些已记录的教学指引？'],security_procurement:['What security or procurement guidance is recorded?','有哪些已记录的安全或采购指引？']};
 const gap=(key:string)=><p data-evidence-gap={key}>{zh?`${labels[key]?.[1]??'提交前须确认的规则'} 当前公开条款未提供可直接展示的具体依据；这不代表学校没有规定。`:`The current published Claims do not provide specific evidence for ${key.replaceAll('_',' ')}. This does not establish absence of university rules.`}</p>;
 const rows=(ids:string[])=>ids.map(id=>{const c=view.claims.find(c=>c.id===id);if(!c)throw Error(`Published Claim reference missing: ${id}`);return <PublishedClaim key={id} claim={c} zh={zh} scope={view.claimScopes?.[id]} sharedUiText={sharedUiText}/>;});
 const note=<p lang={zh?'zh':'en'}>{zh?'以下直接展示现有公开条款，英文保留原文。每条适用范围与条件以条款和官方来源为准；工具可用不等于作业或考试许可。':'Existing published Claims are reproduced below. Read the scope and conditions in each Claim and official source; tool access does not establish coursework or exam permission.'}</p>;
 if(faq)return <section id="student-faq" className="policy-v6-faq"><h2>{zh?'常见问题':'Frequently asked questions'}</h2>{note}<div className="policy-v6-faqGrid">{Object.entries(mapping.topics).map(([key,ids])=><details key={key} data-public-faq-topic={key}><summary>{labels[key][zh?1:0]}</summary>{ids.length?rows(ids):gap(key)}</details>)}</div></section>;
 return <section id="v6-submission-guide" className="v6-student-guide"><span id="submission-checklist"/><span id="v6-ai-use-guidance"/><h2>{zh?'提交前：核对已公开条款':'Before you submit: check published Claims'}</h2>{note}{mapping.submissionClaimIds.length?rows(mapping.submissionClaimIds):gap('submission_permission')}{mapping.submissionPermissionGap?gap('assessment_permission'):null}<details id="v6-ai-concerns"><summary>{zh?'AI 使用受到质疑？':'AI use questioned?'}</summary><p>{zh?'本页引用未绑定具体调查、申诉程序或期限。请向适用学院或课程查询正式程序；以下条款不构成程序或期限的确认。':'This reference guide does not bind a specific investigation, appeal procedure or deadline. Consult the applicable unit or course for its formal procedure; these Claims do not confirm a procedure or deadline.'}</p><a href="#claims">{zh?'查看完整公开条款':'Read all published Claims'}</a></details><a href="#student-faq">{zh?'按问题查看全部已公开依据':'Browse published evidence by question'} →</a></section>;
}
function PublishedClaim({claim,zh,scope,sharedUiText}:{claim:PolicyClaim;zh:boolean;scope?:string;sharedUiText:Readonly<Record<string,string>>}){const sourceLabel='Official source';return <article className="v6-compact-evidence" data-public-guide-claim={claim.id}><p lang="en" data-i18n="preserve">{claim.claimText}</p>{scope?<p lang="en" data-i18n="preserve" data-local-reference-scope="true">{scope}</p>:null}<details><summary>{zh?'官方原文、范围与来源':'Original evidence, scope and source'} · {claim.id}</summary>{claim.evidence.map(e=><div key={e.id}><blockquote lang={e.sourceLanguage} data-i18n="preserve">{e.evidenceSnippet}</blockquote><p lang="en" data-i18n="preserve">{e.snippetLocation}</p><a href={e.sourceUrl} target="_blank" rel="noopener noreferrer">{sharedUiText[sourceLabel]??(zh?'官方来源':sourceLabel)} ↗</a></div>)}</details></article>;}
