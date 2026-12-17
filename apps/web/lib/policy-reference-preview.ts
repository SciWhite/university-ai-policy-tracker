import {isPublishedV6Slug, publishedV6Enabled} from "./policy-v6-published-gate";
import { isPolicyV6Preview } from './policy-v6-gate';
import type { PolicyScenePilot, PolicySceneStoryCard } from "@/lib/policy-scene-pilot";

/**
 * Universities whose reviewed record scene (quick guide and art) is published.
 * Base-tier V6 pages still show that scene; full V6 pages use their own V6 scene.
 */
export const publishedReferencePageSlugs = [
  "stanford-university",
  "harvard-university",
  "national-university-of-singapore",
  "utrecht-university",
  "imperial-college-london",
  "unsw-sydney", "university-of-sydney", "university-of-oxford",
  "adelaide-university", "de-la-salle-university", "university-of-queensland",
  "university-of-auckland", "university-of-bristol", "manchester", "edinburgh",
  "ubc", "university-of-johannesburg", "anu",
  "deakin-university", "university-of-surrey", "durham-university",
  "university-of-cambridge", "massachusetts-institute-of-technology",
  "university-of-exeter", "keele-university", "university-of-glasgow",
  "tilburg-university", "university-of-aberdeen", "flinders-university",
  "kingston-university-london", "university-of-victoria-uvic",
  "chalmers-university-of-technology", "cardiff-university",
  "aalto-university", "cornell-university", "university-of-melbourne"
] as const;

export function isPublishedReferencePageSlug(slug: string): boolean {
  return publishedReferencePageSlugs.some(candidate => candidate === slug);
}

/** Universities whose student guide and shared modules are included in this release. */
export const publishedStudentGuideSlugs = [
  "peking-university",
  "california-institute-of-technology", "yonsei-university", "duke-university", "nanyang-technological-university", "ku-leuven", "northwestern-university", "universite-psl", "new-york-university", "city-university-of-hong-kong", "the-hong-kong-polytechnic-university",
  "university-of-california-berkeley", "carnegie-mellon-university", "the-university-of-western-australia", "university-of-amsterdam", "the-london-school-of-economics-and-political-science", "cuhk", "university-of-michigan-ann-arbor", "ucla", "university-of-alberta", "the-university-of-warwick",
  "university-of-california-san-diego", "trinity-college-dublin-the-university-of-dublin", "university-of-illinois-urbana-champaign", "university-of-texas-at-austin", "university-of-birmingham", "lund-university", "brown-university", "pennsylvania-state-university", "university-of-washington", "kth-royal-institute-of-technology",
  "ucl", "yale-university", "princeton-university", "university-of-chicago", "university-of-toronto",
  "stanford-university", "harvard-university", "national-university-of-singapore", "utrecht-university", "imperial-college-london",
  "unsw-sydney", "university-of-sydney", "university-of-oxford", "adelaide-university", "de-la-salle-university", "university-of-queensland",
  "university-of-auckland", "university-of-bristol", "manchester", "edinburgh", "ubc", "university-of-johannesburg", "anu",
  "deakin-university", "university-of-surrey", "durham-university", "university-of-cambridge", "massachusetts-institute-of-technology",
  "university-of-exeter", "keele-university", "university-of-glasgow", "tilburg-university", "university-of-aberdeen",
  "flinders-university", "kingston-university-london", "university-of-victoria-uvic", "chalmers-university-of-technology", "cardiff-university"
] as const;

export const publishedUniversityAiToolsSlugs = [...publishedStudentGuideSlugs, "university-of-pennsylvania", "cornell-university"] as const;

export function isPublishedPolicyReferencePage(slug: string): boolean {
  return isPublishedReferencePageSlug(slug) || publishedStudentGuideSlugs.some(candidate => candidate === slug);
}

export function isPublishedUniversityAiToolsModule(slug: string): boolean {
  return (publishedV6Enabled() && isPublishedV6Slug(slug)) || publishedUniversityAiToolsSlugs.some(candidate => candidate === slug);
}

/** Every university with a published reference scene. */
export const policyReferencePageSlugs = [...new Set([...publishedReferencePageSlugs, ...publishedStudentGuideSlugs])];

/** Existing art stays beside its reviewed topic; original official evidence URLs remain intact. */
export function preparePolicyReferenceScene(scene: PolicyScenePilot): PolicyScenePilot {
  return {
    ...scene,
    showGallerySummaries: true,
    storyCards: scene.storyCards?.map(card => {
      const linkedDimension = card.evidenceHref.match(/^#snapshot-(coursework|exams|disclosure|privacy_data|approved_tools|research_publication)$/)?.[1] as PolicySceneStoryCard["placement"];
      const placement = card.placement ?? linkedDimension ?? (card.artworkSrc.endsWith("nus-mechanism-detector.jpg") ? "coursework" : undefined);
      return { ...card, placement, evidenceHref: placement && card.evidenceHref.startsWith("#snapshot-") ? `#snapshot-evidence-${placement}` : card.evidenceHref };
    })
  };
}

/** Keep a local V6 comparison when a reader clicks the switcher's initial Suspense fallback. */
export function preservePolicyReferenceSearch(href: string, currentSearch: string, environment = process.env.NODE_ENV): string {
  const target = new URL(href, "https://preview.invalid");
  const layout = new URLSearchParams(currentSearch).get("layout");
  const slug = target.pathname.split("/").at(-1) ?? "";
  if (isPolicyV6Preview(slug, layout, environment)) {
    target.searchParams.set('layout', "v6");
    const source = new URLSearchParams(currentSearch);
    for (const key of ['compare', 'view', 'differences']) {
      const value = source.get(key); if (value) target.searchParams.set(key, value);
    }
    return `${target.pathname}${target.search}${target.hash}`;
  }
  return href;
}
