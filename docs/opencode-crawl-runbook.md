# Driving OpenCode for V6 crawl batches (operator runbook)

For an operator agent (Codex, Claude Code) that launches local OpenCode to crawl V6 batches, watches it, checks the
result and hands it over. OpenCode follows `docs/opencode-crawl-spec.md` (the rules and the completion standard); this
doc covers what the operator does around it. Distilled from batch10-oc (2026-11-28) and batch11-oc (2026-11-29).
Binding rules stay in `AGENTS.md`.

## 1. Roles

| Who | Model | Does |
|---|---|---|
| Operator (you) | any | picks schools, writes the launch prompt, launches OpenCode, watches, verifies, reports costs, writes the handover. Never edits the workspace data itself. |
| OpenCode controller | `anthropic/claude-opus-5-5#high` | follows the spec end to end: S0 inputs, `pnpm v6:run`, the third layer, coverage, `RESULT.md` |
| ChatGPT (owner's Chrome) | project "eduaipolicy.org 审计", Extra High | third discovery layer, one chat per school (spec §4.2); costs ChatGPT quota, not API credit |
| OpenCode subagents | Sonnet 5.5 `#medium` / Haiku 5.5 / Opus only for the spot-check | Chrome source hunts, fallback audits; coverage maps and triage; independent spot-check (spec §4.4) |

The scope is S0–G1 plus coverage. Drafting, review and release are separate pipeline steps (`docs/v6-pipeline.md`).

## 2. Pick the schools

Take the next QS ranks not yet V6, 9–10 per batch. Check both lists live (one request each):

```bash
curl -s https://eduaipolicy.org/api/public/v1/policy-pages/v6.json        # live V6 slugs (223 on 2026-11-28)
curl -s https://eduaipolicy.org/api/public/v1/universities.json           # summary text has "QS 2026 rank =NNN"
```

Make sure no other session or workspace already holds them (`ls …/.local/policy-v6/`).
- Batches so far:
  - batch9: =219–=240 (live);
  - batch10-oc: 242–250;
  - batch11-oc: =251–=259.
  Rank 241 is not in the tracker.
- Next in rank order (2026-11-28 list):
  - =262 aberdeen, navarra, surrey;
  - =265 charles, upf;
  - 267 ntnu;
  - 268 griffith;
  - =269 metu, ucsi;
  - 271 warsaw;
  - then =272 american-university-of-sharjah, nc-state, cologne; 275 virginia; …
- Language per school:
  - Use the country table in `apps/web/lib/school-languages.ts` (Spain `es`, Czechia `cs`, Norway `nb`, Poland `pl`, Malaysia `ms`, Hong Kong `zh-Hant`).
  - Earlier batches gave Catalan schools `ca` (UAB), and gave Taiwan schools `zh` even though the table says `zh-Hant`.
  - Flag such choices in the prompt; let the controller decide and record them.

## 3. Launch prompt

Copy the latest template and change only the batch block:
`/Users/newvolume/Library/Application Support/Claude/side-session-notes/local_be50215b-312e-4db1-8466-a320e4f5e687/opencode-batch11-launch-prompt.md`.
It must contain:
- the spec path to read first (it is binding);
- batchId `batchNN-oc-YYYYMMDD`, revision, placeholder contentId, mode `add`;
- the workspace `/Users/newvolume/Documents/uapt-v6-source-metadata/.local/policy-v6/<batchId>/`;
- the school table (slug, rank, abbr, language);
- the model per task (spec §4.4) and "ChatGPT first" (spec §4.2);
- the hard limits;
- a final answer in Simplified Chinese.
Keep a copy of each prompt next to the run log.

## 4. Launch

```bash
cd /Users/newvolume/Documents/university-ai-policy-tracker
OC="/Users/newvolume/Library/Application Support/ai.opencode.desktop/cli/2.4.2-arm64/opencode-cli"   # version dir may change
export UAPT_CRAWL4AI_PYTHON=/Users/newvolume/Documents/university-ai-policy-tracker/.local/tools/crawl4ai-venv/bin/python
export FIRECRAWL_API_KEY="$(grep '^FIRECRAWL_API_KEY=' .env.agents.local | cut -d= -f2-)"   # never echo it
caffeinate -i "$OC" run --standalone --auto -m "anthropic/claude-opus-5-5#high" \
  --title "V6 <batchId> crawl" "$(cat <prompt.md>)" > <notes>/<batchId>-run.log 2>&1
```

- `--standalone` is required. Without it the run goes to OpenCode's background service, and the exported variables
  never reach its tools.
- `--auto` approves tool permissions.
- `caffeinate -i` keeps the Mac awake (batch 9 lost 2 h to a sleeping operator machine).
- Run it as a tracked background job of your own harness and wait for its exit. Never use `nohup`/`&`/`setsid`.
- A smoke test first is cheap ($0.12):
  `"$OC" run --standalone --auto -m anthropic/claude-opus-5-5 'Run echo SMOKE=$UAPT_CRAWL4AI_PYTHON and reply with its output.'`
- To send a follow-up to the same controller (e.g. an extra pass), find its session id and continue it:
  `sqlite3 ~/.local/share/opencode/opencode.db "select id from session_v2 where title like 'V6 <batchId>%'"`, then
  `"$OC" run --standalone --auto -s <session id> -m "anthropic/claude-opus-5-5#high" "<follow-up>"`.
- One batch takes about 1.5–2.5 h. Several ChatGPT tabs open in the owner's Chrome; tell the owner not to close them.

## 5. Watch (cheap, file-based)

Poll every 90–120 s, print only changes:
- workspace: `batch.json`, `chatgpt-audit/*.json` count (with `"auditor": "ChatGPT…"`), `gates/discovery.json` mtime,
  `coverage/*.json` count, `RESULT.md`;
- repo guard: `git -C <checkout> status --short` and `rev-parse HEAD` must not change (other than files you made);
- model guard: subagent sessions that use Opus, other than the spot-check, break spec §4.4:
  `sqlite3 ~/.local/share/opencode/opencode.db "select title, json_extract(model,'$.id') from session_v2 where time_created > <launch ms> and parent_id is not null"`.

## 6. Verify after exit

Run all of these yourself; never take the controller's word for them:

```bash
WS=<workspace>
python3 scripts/v6-pipeline/gates.py --workspace $WS discovery | grep -E '"status"|failureCount'   # pass, 0
git status --short; git rev-parse HEAD                                                            # unchanged
grep -cE 'fc-[a-f0-9]{20}' <run log>                                                              # 0 (no key leaked)
```

Then, in Python over `$WS/captures/*/*.json`:
- count receipts by `status`;
- for non-`rendered_dom` receipts, the sha256 of `.body` must equal `rawSha256` (0 mismatches);
- no `.txt` may contain `email protected`;
- count usable receipts per school (200 and no `textError`);
- count `coverage/<abbr>.json` items by `status` and read every `gap`: it must be dated, list what was attempted, and
  never say a policy does not exist;
- in `RESULT.md`, read the deviations and open questions.

## 7. Costs

Read the costs from the OpenCode database, never from estimates:

```bash
sqlite3 ~/.local/share/opencode/opencode.db "select json_extract(model,'$.id'), count(*), round(sum(cost),2)
  from session_v2 where time_created >= <controller time_created> group by 1"
```

| Batch | Schools | Cost | Per school | Notes |
|---|---|---|---|---|
| batch10-oc | 9 | $42.79 | $4.75 | Opus subagents for 4 audits + 2 hunts |
| batch11-oc phase 1 | 10 | $29.66 | $2.97 | Sonnet#medium audits/hunts, Haiku maps |
| batch11-oc ChatGPT pass | 10 | $13.22 | — | same controller, second pass |

- The controller (Opus high) is the largest item: $19.3 of batch11's total, about 45%.
- Running ChatGPT from the start instead of as a second pass should bring a batch of 10 to about $30–35.
- The credit is "API credit (Ultra)", $200, and expires 2026-12-01 19:00 GMT-5. OpenCode spent $105.47 on Anthropic since
  2026-11-08, which leaves about $94.5 after batch11.
- ChatGPT work costs the owner's ChatGPT quota, not this credit.

## 8. Lessons

- **ChatGPT is the best third layer.** Its audits named 2–3× the official documents of a Sonnet web audit, e.g.
  Strathclyde 21 vs 7, UNAL 26 vs 8. The Sonnet audit is the fallback.
- **The JSON in a code block is not checked against the file card.** When the controller takes ChatGPT's JSON from a
  code block, nothing compares it with ChatGPT's file card, and `checkedOn` is whatever ChatGPT wrote. Accept this, but
  say it in the handover.
- **Crawl depth is better than the hand-run batches.** batch10 had about 62 usable sources per school and batch11 57,
  against about 38–41 in batches 8–9. Hash checks came out 0 mismatches every time.
- **G1 trusts the requested URL, not `finalUrl`.** Vanderbilt f14 was an official URL that redirected to a marketing
  site. The spec now makes the controller check `finalUrl`; a code fix to `gates.py` is still open.
- **Vendor-hosted school pages are not decided yet.** LibGuides, Canvas, smartcatalogiq, Chaoxing and gwdg.de pages stay
  dated gaps until the owner sets a rule (batches 4/6/8 had added such domains). The controller still added the
  school's own campus or affiliated domains to `extraDomains` (`bnuzh.edu.cn`, `umg.eu`, `hitsz.edu.cn`); the reviewer
  decides on them.
- **Links with tokens expire.** Attachment links with tokens (Tianjin x130/x131), like TYPO3 `securedl`, may die;
  prefer durable paths.
- **Gaps cluster on Asian and Latin American sites.** Expect more gaps there (logins, CAPTCHAs, scanned PDFs, intranet
  483), e.g. ITB 6/11, UTP/TJU/UNAL 5/11. They stay gaps. There is no OCR in the pipeline.
- **The UMass pattern.** A whole domain may 403 plain HTTP; then most captures are `rendered_dom` (69 at UMass).
  OpenClaw cannot watch those later.
- **Firecrawl keys.** OpenCode's own Firecrawl MCP key ran out on 2026-11-29. The pipeline's `firecrawl` CLI picks
  another key with credit (829/1000 left that day); check it with `firecrawl --status`, and never print keys.
- **OpenCode's config holds a key in plain text.** `~/.config/opencode/opencode.json` has a plaintext Firecrawl key:
  never `cat` it unredacted.
- **`parentRelease` is a placeholder in these workspaces.** Set it to the live release before S3.
  `policy-inventory-status.py` still refuses ("Knowledge entry differs from current frozen phase"); this has been known
  since batch 3, and the batches keep using the `20261011-integration-v5` derivation (`tools/derive_history.py`).

## 9. Handover

The handover is a short note in Chinese with the following, in this order:
- the workspace path;
- the school list;
- the G1 result;
- your verification numbers;
- coverage gaps per school;
- the open decisions;
- the cost of the batch and the credit left;
- the files to review:
  - `RESULT.md`, `gates/discovery.json`, `run/summary.json`, `coverage/*.json`;
  - `chatgpt-audit/*`, `hunt/*.md`, `extra-sources.tsv`;
  - a few receipts.

The owner reviews separately; agent review only, never a human-review step.
Never push, release, purge or notify from these runs.
