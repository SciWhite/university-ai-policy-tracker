# V4/V5 retirement plan

Repository status, 2026-12-28. The original option comparison and the 54-school
readback are preserved at `git show 677422ec:docs/v4-v5-retirement-plan.md`.
They describe the November baseline. Code changes require a program release
with owner approval.

## 1. Completed in the repository

- `fb699df3` removed the enforcement modules, the old homepage and ETH previews,
  and the Tulsa workspace. V6 now owns the retained strings, procedure data,
  scene records and homepage copy. The shared page loader is
  `apps/web/lib/university-page-data.ts`. Trust pages use the shared layout.
- `170ddb4f` moved seven Harvard facts into the V6 procedure projection.
  See the [review and its source limitations](audits/harvard-v6-procedures-20261217/REVIEW.md).
  A fresh crawl is a separate maintenance task.

## 2. Remaining checks

Keep the frozen history hashes, `pku-v5-20261014*` revisions, private inventory
inputs and server retention references. A name alone does not prove a file
can be removed. All 105 V5 scene filenames occur in
`apps/web/lib/policy-scene-new-records.json`, imported by `policy-scene-pilot.ts`.
Three of the four home-v4 assets occur in `apps/web/lib/home-v6-copy.ts`.
Keep referenced assets. For the remaining `library-study-v1.webp`, check
historical consumers and require 14 days of nginx logs showing no requests
before proposing removal.

## 3. Deprecation window for `/api/public/v1/policy-pages/v5.json`

The empty list is still a public response. Phase 1 headers were observed
on 2026-12-28. See [dates and successor](public-api-deprecations.md).
Keep the minimum announcement period and confirm when the notice shipped.

1. **Announce (from the announcing program release, at least 30 days).**
   - Add `Deprecation` and `Sunset` response headers (RFC 9745 / RFC 8594), and a
     `Link: </api/public/v1/policy-pages/v6.json>; rel="successor-version"`.
   - Mention the change in the API docs and the public changelog.
2. **Gone (after the sunset date, 90 days).**
   - Return `410 Gone` with a JSON body that points to the V6 endpoints.
   - Count requests from nginx logs; GSC is not relevant for an API.
3. **Remove** the route after the 90 days, if traffic is negligible. Otherwise
   extend the 410 period.
