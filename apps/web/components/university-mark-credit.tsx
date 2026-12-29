import React from "react";
import credits from "@/lib/university-mark-attributions.json";

export function UniversityMarkCredit({ pathname }: { pathname: string }) {
  const match = pathname.match(/^\/(?:([^/]+)\/)?universities\/([^/]+)\/?$/);
  if (!match || !Object.hasOwn(credits, match[2])) return null;
  const source = credits[match[2] as keyof typeof credits];
  return <p>{match[1] === "zh" ? "校标来源：" : "Logo source: "}
    <a href={source.url} data-i18n="preserve">{source.name}</a></p>;
}
