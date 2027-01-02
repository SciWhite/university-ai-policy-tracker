import type {PublicEntitySummary} from '@uapt/shared';
import type {SupportedLocale} from './i18n';
import {getLocalizedAlternates} from './i18n-metadata';
import {getIndexRecoveryPilotLocaleRestriction} from './index-recovery-pilot';
import {getLocalizedInstitutionName} from './institution-localization';
import {getAbsoluteSiteUrl} from './site-url';
import {buildPolicyV6SeoTitle} from './policy-v6-seo-title';
import {getV6IndexRecoveryMetaDescription} from './v6-index-recovery-pilot';

/** UI metadata only; does not assert approved policy translations or snapshot status. */
export function universityPolicySeo(summary: PublicEntitySummary, locale: SupportedLocale, generalRules = false) {
  const slug = summary.entity.slug;
  const name = getLocalizedInstitutionName(slug, summary.entity.name, locale);
  const restriction = getIndexRecoveryPilotLocaleRestriction(slug);
  const alternates = getLocalizedAlternates(`/universities/${slug}`, locale, restriction ? {restrictLocales: restriction} : undefined);
  if (generalRules) {
    const title = summary.entity.name + (locale === 'zh' ? ' 相关规定' : ' — Related rules');
    const description = locale === 'zh'
      ? `查看${name}的相关规定、适用范围及官方来源。具体要求请以原文为准。`
      : `Explore rules and official sources for ${name}. Check the original documents for the scope and conditions of each rule.`;
    return {title, description, alternates};
  }
  const title = buildPolicyV6SeoTitle(slug, summary.entity.name, locale);
  const pilotDescription = getV6IndexRecoveryMetaDescription(slug, locale, {
    generalRules,
    claimCount: summary.claims.length,
  });
  const description = pilotDescription ?? (locale === 'zh'
    ? `查看${name}的 AI 使用政策记录、已审核条款及官方来源。课程、考试和院系的具体要求以原始证据为准；工具可用不代表获准用于考核。`
    : `Explore ${name}'s AI policy record, reviewed claims and official sources. Course, assessment and unit conditions remain distinct; tool access does not grant assessment permission.`);
  return {title, description, alternates};
}

export function universityPolicyStructuredData(summary: PublicEntitySummary, locale: SupportedLocale, generalRules = false) {
  const seo = universityPolicySeo(summary, locale, generalRules);
  const url = String(seo.alternates.canonical);
  return {
    '@context': 'https://schema.org', '@type': 'WebPage', inLanguage: locale, name: seo.title, description: seo.description, url,
    dateModified: summary.lastChangedAt ?? summary.lastCheckedAt,
    isPartOf: {'@type': 'WebSite', name: 'University AI Policy Tracker', url: getAbsoluteSiteUrl('/')},
    mainEntity: {'@type': 'Dataset', name: generalRules ? seo.title : summary.citationTitle, description: seo.description,
      url: summary.publicPageUrl ?? summary.canonicalUrl,
      license: 'https://creativecommons.org/licenses/by/4.0/', isAccessibleForFree: true,
      creator: {'@type': 'Organization', name: 'University AI Policy Tracker', url: getAbsoluteSiteUrl('/')},
      distribution: {'@type': 'DataDownload', name: `${summary.entity.name} public JSON record`, encodingFormat: 'application/json',
        contentUrl: summary.apiUrl ?? getAbsoluteSiteUrl(`/api/public/v1/universities/${summary.entity.slug}.json`)}}
  };
}
