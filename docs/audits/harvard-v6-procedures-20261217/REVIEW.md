# Harvard V6 procedures: agent review (2026-12-17)

Scope: the seven Harvard facts that the retired V4/V5 enforcement page showed
(`harvard-fact-01`, `-04`, `-06`, `-09`, `-12`, `-13`, `-14`) now appear in
Harvard's V6 compact guide as `published_supplement` rows under
`procedures` in `data/policy-v6-compact-projections.json`. Statements and
Chinese summaries live in `apps/web/lib/policy-v6-procedure-supplements.json`,
and the projection validator in `lib/policy-v6-student-actions.ts` refuses any
row whose text, quotes, URLs or snapshot hashes differ from those facts.

Review state: agent review only. There was no human review and no
institution confirmation.

The Harvard source pages (bokcenter.harvard.edu, secretary.college.harvard.edu,
oaisc.fas.harvard.edu) could not be fetched from the review environment, so
both reviews checked the rows against the stored verbatim quotes only. No live
readback was done.

## Placement

| Group | Rows |
|---|---|
| Investigation & response | 01 (Bok Center: detector output), 04 (Bok Center: instructor meeting), 06 (Honor Council statement, ordinarily within three days), 13 (SAIF support) |
| Possible outcomes | 09 (two votes, possible postponement), 14 (outcome list) |
| Review & appeal | 12 (reconsideration and appeal) |

`harvard-fact-06` carries a `deadline` row. Its quote is a verbatim sentence of
the evidence, and it does not compute a date.

## Round 1 (independent reviewer): changes required

- 04: the statement linked the meeting to an Honor Council referral that the
  quote does not mention, and said "promptly" where the quote says "soon after
  the work is submitted". Rewritten from the quote.
- 13: "accompaniment" was stated as given, but the quote says SAIFs "may
  accompany". Also, "undergraduate students" was inferred. Rewritten.
- 14: the two extra sanctions apply only "for cases of academic dishonesty".
  Added, together with the caveat that this is not a set penalty for AI use.
- 01, 06, 09, 12: tense, missing conditions and omissions in the Chinese
  summaries fixed. The 06 deadline text now says "if they differ".
- All rows: the scope lines were rewritten to say whether each source is advice
  to instructors or Harvard College Honor Council procedure that is not specific
  to AI use.

## Round 2 (new independent reviewer): changes required for 09 only

- 09: the Chinese summary mentioned postponement but the English text did not.
  The sentence was added to the English text from the quote, and "rules of the
  Faculty" was rendered as "Faculty 规则".
- 04 and 12: optional notes applied (the purpose of the instructor's questions,
  and shorter text for 12). The scope lines for 06, 09, 12 and 14 were shortened
  as the reviewer suggested.

The round 2 changes follow the reviewer's own suggested fixes. They have not had
a third review. After round 2 one space was added in the 09 Chinese text
("或 Faculty 规则"); the meaning is unchanged.

## Render check (local production build)

A local production build with this data shows all seven rows on
`/universities/harvard-university` in English and Chinese, in the three
procedure groups, and no evidence-gap line. The 06 deadline text renders.
Other locales show the new rows in English until reading translations for
them are accepted. The Harvard source pages could not be reached from the
build machine, so the quotes were checked against the stored snapshots and
hashes only, not read back live.

## Open, outside this change

- Harvard's `academic_integrity` topic summary still says "General
  discipline/appeal procedures remain unreviewed" (zh: 一般处分及申诉程序尚未审核).
  It is bound to the V6 record through `topicBasis`, so changing it needs a
  `content:correct` record correction (`topicSummaries.academic_integrity`).
- That topic's `meaningZh` does not say the same as `meaningEn`.
- The guide does not label each procedure group with its source (instructor
  advice vs College procedure). That is a UI change, not content.
