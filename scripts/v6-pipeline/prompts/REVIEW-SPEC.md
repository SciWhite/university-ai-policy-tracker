# Light review (owner rule 2026-12-29)

From batch 28, use a different model from the writer (default Claude Sonnet 5.6 medium). Give each school a quick, practical check. "Good enough" passes.

Per school, read the brief `<batch>/review-brief/<abbr>.md` (page text in English and Chinese, quotes, tools, gaps). Open
`<batch>/captures/<abbr>/*.txt` only when a statement looks doubtful. Quotes are already verified verbatim. Do not re-check them.

Only issues that would mislead a student qualify as a `blocker`.
- a rule, deadline, penalty, permission or tool access that the quoted source does not support, or that is clearly stronger.
- a rule for one course, faculty, staff group or journal shown as university-wide.
- Chinese that changes the meaning (may/must, numbers, dates, who it applies to).
- a source of another university, or a page that says something was reviewed or approved by the university.

Do not block for missing topics or gaps (one or two missing items still pass), style, length, wording preferences, thin
sources, or a caveat you would have liked. Note at most 3 of these per school as `minor`, or none.

Write `<batch>/review/findings/<slug>.json` (use the configured reviewDir). Record your actual model and effort.
Copy `packetSha256` exactly from the school brief you read. If the packet changes, review the updated brief before issuing new findings.

```json
{"slug":"...","packetSha256":"<64 hex characters from this school's brief>","decision":"accept|reject","reviewedAt":"<current UTC ISO time from `date -u`>","reviewer":"claude-sonnet-5-6 medium","method":"light review 2026-12-29",
 "findings":[{"severity":"blocker|minor","where":"topic:exams.summary.zh","problem":"...","evidence":"quote or capture:line","suggestedText":"exact EN and/or ZH replacement"}]}
```

`reject` only if there is a blocker. Every blocker needs exact replacement text or "remove". Never use the severity `fix`.
Read every school's whole brief yourself. Never accept a school you did not read. Do not edit any other file, do not spawn agents,
do not contact outside services. Report one line per school (accept/reject, number of blockers, the worst problem in one sentence).
