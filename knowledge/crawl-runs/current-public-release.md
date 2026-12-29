---
title: Current Public Release
authoritativeLevel: derived_snapshot
generatedAt: 2026-12-29T00:54:20.367Z
sourceFiles:
  - data/public-releases/current.json
  - data/entity-aliases.json
  - data/rankings/ranking-index.json
  - apps/web/lib/staged-public-data.ts
sourceCommands:
  - pnpm knowledge:update
refreshCadence: after each public release promotion
canonicalBoundary: This file is a retrieval summary only and cannot create public claims.
---
# Current Public Release

This snapshot summarizes the current public release manifest and the staged
public merge. It is for retrieval and planning only. The public release
manifest and generated public JSON remain authoritative for what is promoted.

## Release Manifest

- Release ID: `public-release-20260924-002`
- Published at: `2026-09-24T23:31:02.306Z`
- Promoted artifact directories: 829

## Public Dataset Summary

| Metric | Value |
| --- | ---: |
| Public universities | 815 |
| Public claims | 5506 |
| Evidence records | 5830 |
| Official source attributions | 3214 |
| Public recent-change records | 468 |

Duplicate university identities are merged through `data/entity-aliases.json`
before counting.

## Review State Summary

| Scope | State | Count |
| --- | --- | ---: |
| Entity | `agent_reviewed` | 813 |
| Entity | `needs_review` | 2 |
| Claim | `agent_reviewed` | 5500 |
| Claim | `needs_review` | 6 |

Review state is not the same as confidence. This snapshot does not change any
review state.

## Source Language Distribution (top 12)

Original-language evidence remains canonical. 61 language
tags appear across the evidence set.

| Source language | Evidence count |
| --- | ---: |
| `en` | 3625 |
| `de` | 274 |
| `fr` | 174 |
| `es` | 155 |
| `zh-CN` | 138 |
| `en-US` | 136 |
| `en-GB` | 135 |
| `ja` | 130 |
| `it` | 117 |
| `ko` | 109 |
| `zh` | 90 |
| `zh-Hant` | 64 |

## Ranking Coverage In Public Dataset

This table reports ranking metadata coverage for the 815
public universities. It does not imply that all rows in the ranking sources are
covered.

| Ranking source | Public coverage | Source rows | Source status |
| --- | ---: | ---: | --- |
| qs 2026 | 815/815 | 857/1000 | partial |
| the 2026 | 476/815 | 1000/1000 | complete |
| arwu 2025 | 431/815 | 1000/1000 | complete |
| usnews 2025-2026 | 479/815 | 1000/1000 | complete |
| cwts 2025 | 321/815 | 1000/1000 | complete |
