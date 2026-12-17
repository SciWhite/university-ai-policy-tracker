# V6 label repair, QS 51-70 (2026-12-11)

Scope: the six full-tier schools whose live topic cards still show generic
per-status labels ("Conditions apply", "Requirements apply", ...) or an all-gray
page. Labels only; no Claim, quote, status or summary changes.

Files: `proposals.json` (labels, holds, reasons, next actions),
`source-quote-check.json` (per-evidence fetch and strict quote match),
`evidence/` (URL, hash and link list for pages that are not claim sources).

## Result after independent review

| School | Ready labels | Held | Why held |
|---|---:|---:|---|
| Carnegie Mellon | 9 | 0 | |
| Amsterdam | 7 | 2 | uva-claim-003 quote gone from the rewritten task force page |
| HK PolyU | 3 | 6 | Revised student guide (2026-05): applies to all assessments, requires acknowledgement, bans personal/confidential input. Needs a V6 update with new Claims |
| Bristol | 8 | 1 | claim-bristol-001 source returns 404 |
| NYU | 0 (9 drafted) | 9 | Every www.nyu.edu source returns 403 to this host; re-check quotes from the operator machine |
| Paris-Saclay | 0 | all | University-wide 2025-26 rules (CFVU, 26 May 2025) require AI disclosure; whether they are current for 2026-27 is not established. Status change needs its own review |

Independent review: 34 non-held labels, 21 accepted, 13 revised (applied).
All holds justified; corrected facts are recorded in `proposals.json`.

## Applying

The V6 page data in git is older than production (last data commit 2026-11-01;
live labels for QS 71-120 and Aalto are newer). Apply these labels on the
machine that holds the current content tree, through the normal content release,
not on this branch's `data/`. The code fix on this branch (navigation link) and
the merged codex repair branch need a program release.
