# Public API deprecations

## `/api/public/v1/policy-pages/v5.json`

- **Status:** deprecated (phase 1 of [v4-v5-retirement-plan.md](v4-v5-retirement-plan.md) §3).
- **Successor:** `/api/public/v1/policy-pages/v6.json`.
- **Headers on every response:**
  - `Deprecation: @1797465600` (2026-12-17, RFC 9745)
  - `Sunset: Mon, 01 Feb 2027 00:00:00 GMT` (RFC 8594)
  - `Link: </api/public/v1/policy-pages/v6.json>; rel="successor-version"`
- **Body:** unchanged. It already lists no slugs (`"slugs": []`).
- **Next phase:** after the sunset date, a later program release returns
  `410 Gone` with a JSON body that points to the V6 endpoints, for 90 days.
  Then the route is removed if nginx logs show negligible traffic.

The sunset date assumes the announcing program release ships before
2027-01-02, so clients get at least 30 days of notice. If it ships later, move
`V5_PAGES_SUNSET_AT` in the route and this page in the same change.
