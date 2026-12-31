import {readV6RecordCorrections} from "@/lib/v6-effective-records";
import React from "react";
import type { SupportedLocale } from "@/lib/i18n";
import { loadSelectedChangeOverview } from "@/lib/change-events-api";
import { PolicyV6ChangesClient } from "./policy-v6-changes-client";

export async function PolicyV6Changes({slug,hasClaims=true,recordSha256,locale,sharedUiText={}}:{slug:string;hasClaims?:boolean;recordSha256?:string;locale:SupportedLocale;sharedUiText?:Readonly<Record<string,string>>}) {
  const initial=await loadSelectedChangeOverview(slug,recordSha256);
  return <PolicyV6ChangesClient hasClaims={hasClaims} key={`${slug}:${recordSha256}`} slug={slug} recordSha256={recordSha256} locale={locale} sharedUiText={sharedUiText} initial={initial} hasHeldRecords={Boolean(readV6RecordCorrections()?.heldBySlug[slug]?.length)}/>;
}
