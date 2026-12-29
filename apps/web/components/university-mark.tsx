"use client";

import React, { useState, useRef, useEffect, type CSSProperties } from "react";
import marks from "@/lib/university-marks.json";
import displayOverrides from "@/lib/university-mark-display-overrides.json";
import { getExportedTitleMark, getLocalTitleMark, getLocalCompactMark, getPublishedCompactMark, legacyTitleBacking, requiresPublishedCompactGeometry, requiresLocalCompactGeometry, type UniversityMarkSize } from "@/lib/local-university-marks";
import { universityIdentitySlugs } from "@/lib/canonical-university-slug";

const additionalMark = (slug: string, size: UniversityMarkSize) => size === "hero"
  ? getExportedTitleMark(slug) ?? getLocalTitleMark(slug, size)
  : getPublishedCompactMark(slug, size) ?? getLocalCompactMark(slug, size);

export function UniversityMark({
  slug: requestedSlug,
  size = "small",
}: {
  slug: string;
  size?: UniversityMarkSize;
}) {
  // Marks stay bound to the slug they were accepted under; a merged identity
  // reuses an accepted mark filed under a retired alias slug before any
  // development-only candidate.
  const identitySlugs = universityIdentitySlugs(requestedSlug);
  const slug = identitySlugs.find((item) => item in marks)
    ?? identitySlugs.find((item) => additionalMark(item, size))
    ?? requestedSlug;
  const legacyMark = marks[slug as keyof typeof marks];
  const mark = size !== "hero" && (requiresPublishedCompactGeometry(slug) || requiresLocalCompactGeometry(slug)) ? undefined : legacyMark;
  const candidate = additionalMark(slug, size);
  // An explicit whole-school title export can replace a faculty lockup.
  // Never let a development-only candidate displace an accepted mark.
  const exportedTitle = size === "hero" && candidate && "source" in candidate;
  const local = !mark || exportedTitle || (size === "directory" && candidate?.legacyGeometryCorrection)
    ? candidate : undefined;
  const displayOverride = process.env.NODE_ENV === "development"
    ? displayOverrides[slug as keyof typeof displayOverrides] : undefined;
  const hero = size === "hero";
  const backing = local?.backing ?? (hero && mark ? legacyTitleBacking(slug) : undefined);
  const darkBacking = hero && backing ? backing === "dark"
    : Boolean(mark?.[5] || local?.backing === "dark" || displayOverride?.backing === "dark");
  const [failedSource, setFailedSource] = useState<string>();
  const detailed = hero || Boolean(mark?.[6]);
  const width = local?.width ?? (mark ? Number(mark[detailed ? 3 : 1]) : 0);
  const height = local?.height ?? (mark ? Number(mark[detailed ? 4 : 2]) : 0);
  const wide = exportedTitle ? height > 0 && width >= 3 * height : mark?.[6] && !local;
  const source = local ? ("source" in local ? String(local.source) : `/api/local/university-marks/${local.file}`) : mark
    ? `/assets/university-marks/20261013/${mark[0]}/${detailed ? "hero" : "small"}.webp`
    : undefined;
  const imageAvailable = source && source !== failedSource;
  const status = !local ? "accepted" : !("source" in local) ? "local-candidate"
    : hero ? "exported-title" : "published-compact";
  const image = useRef<HTMLImageElement>(null);
  useEffect(()=>{const node=image.current;if(source&&node?.complete&&node.naturalWidth===0)setFailedSource(source);},[source]);
  const localStyle = local ? {
    "--local-mark-width": `${local.displayWidth}px`,
    "--local-mark-height": `${local.displayHeight}px`,
    "--local-mark-frame-width": local.frameWidth ? `${local.frameWidth}px` : undefined,
    "--local-mark-frame-height": local.frameHeight ? `${local.frameHeight}px` : undefined,
  } as CSSProperties : undefined;
  // Reserve clear space inside the carrier when the official mark requires it.
  const titleStyle = exportedTitle && local ? {
    ...localStyle,
    minWidth: local.minimumDisplaySlot?.[0] ?? local.minimumWidth + 8,
    minHeight: local.minimumDisplaySlot?.[1] ?? Math.ceil(local.minimumWidth * height / width) + 8,
  } : localStyle;
  return (
    <span
      className={`university-mark university-mark--${size}${mark && !local && imageAvailable ? " university-mark--accepted" : ""}${local && imageAvailable ? " university-mark--local" : ""}${darkBacking && imageAvailable ? " university-mark--reversed" : ""}${wide ? " university-mark--wide" : ""}`}
      data-university-mark={requestedSlug}
      data-mark-status={imageAvailable ? status : source ? "image-failed" : "unavailable"}
      data-mark-publication-approved={local ? "false" : undefined}
      data-mark-minimum-width={local?.minimumWidth}
      style={titleStyle}
      aria-hidden="true"
    >
      {imageAvailable ? (
        <img
          ref={image}
          src={source}
          alt=""
          width={width}
          height={height}
          loading={hero ? "eager" : "lazy"}
          decoding="async"
          style={local ? undefined : { maxWidth: width, maxHeight: height }}
          onError={() => setFailedSource(source)}
        />
      ) : <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m3 8 9-5 9 5H3Zm2 3v8m5-8v8m4-8v8m5-8v8M3 21h18" />
      </svg>}
    </span>
  );
}
