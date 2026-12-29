# OpenCode crawl spec: V6 discovery and capture (S0–G1)

For a local OpenCode run (Claude Opus 5.5 as the controller, cheaper Claude models as subagents, Chrome available) that
crawls the next schools for V6. The output is a batch workspace the V6 pipeline (`docs/v6-pipeline.md`) picks up at S3
without rework. Written 2026-11-28. Binding rules stay in `AGENTS.md`; this doc does not relax any of them.

Scope: **S0 inputs → S1 discovery (three layers) → S1d capture → G1 pass**, plus a per-school coverage report.
Not in scope: drafting (S3), review (S4), source metadata (S5), assembly, bundles, releases. Stop at G1 and hand over.

## 1. Hard limits (never)

- No writes to production or public data: nothing under the repo's `data/`, `apps/`, `packages/`, `scripts/`, `docs/`
  (except your own notes inside the batch workspace), no `runtime/` releases, no host, no SSH.
- No git writes: no commit, push, branch, stash, reset, checkout, merge or PR. `git status`/`git log` reads are fine.
- No release step of any kind: no `content-release.py`, `content:bundle`, `uapt-program-release.py`, `v6:assemble`,
  `v6:event`, `v6:openclaw-enroll`. No Cloudflare, DNS, cache purge, IndexNow, GSC.
- Never relax a gate: no `UAPT_V6_DRAFT_WITHOUT_DISCOVERY_GATE`, no edits to `gates.py`, `capture.py` or any validator,
  no hand-written or edited capture receipts, `.body` or `.txt` files. A capture is only what `v6:capture` or
  `v6:render-capture` wrote.
- Private material stays private: the workspace, the private inventory (`.local/policy-inventory/`) and candidate data are
  never uploaded, pasted into a public site, or sent to a third-party service (the web search and Firecrawl queries
  you send are search terms only, never file contents).
- Secrets: never print, echo, log or copy `.env.agents.local` or `.local/secrets/`. Load only `FIRECRAWL_API_KEY`
  into the environment (§3). Do not read or display OpenCode's own `auth.json` or MCP config values.
- Never bypass a bot check, login, paywall, Incapsula/Cloudflare challenge or robots refusal. A blocked page is an access
  gap, not a problem to solve.
- No human-review steps: never stop to ask for manual review. Agent review only (AGENTS.md).

## 2. Paths

| What | Path |
|---|---|
| Code checkout (run every command from here) | `/Users/newvolume/Documents/university-ai-policy-tracker` (main, read-only for you) |
| Batch workspace | `<assigned-checkout>/.local/policy-v6/<batchId>/` |
| Crawl4AI interpreter | `UAPT_CRAWL4AI_PYTHON=/Users/newvolume/Documents/university-ai-policy-tracker/.local/tools/crawl4ai-venv/bin/python` |
| Firecrawl CLI | `~/.local/bin/firecrawl` (default `FIRECRAWL_BIN`) |
| Private inventory (read-only) | `.local/policy-inventory/revisions/20261011-integration-v5/` (pointer `.local/policy-inventory/current.json`) |
| Last finished batch, for reference | `…/policy-v6/batch9-20261126/` (`batch.json`, `RESULT.md`, `tools/derive_history.py`) |

Read before you start: `AGENTS.md`, `docs/v6-pipeline.md` §1–§3, `docs/crawler-policy.md`,
`scripts/v6-pipeline/prompts/CHATGPT-AUDIT.txt`, `scripts/v6-pipeline/prompts/DRAFT-BRIEF.md` ("Quality rules": it lists
what the drafter needs, so it tells you what to find), `scripts/v6-pipeline/batch.example.json`.

Use the workspace path assigned in the dispatch. Do not recreate the old metadata worktree or move an existing batch.

## 3. S0: workspace and inputs (G0)

1. Write `batch.json` from `batch.example.json`: `mode: "add"`, a new `batchId`, `revision`, `contentId`, and per school
   `slug`, `rank` (as listed, e.g. `"=244"`), `abbr` (short, lowercase, unique), `language` (the school's own language:
   the institution's, else its region's or country's), `extraDomains` (parent bodies only, e.g. a university system
   domain), `firecrawl` {`domain`, `mapQuery`, `queries`}. Add `discovery.multiPartSuffixes` for registrable suffixes the
   batch needs and the default lacks (default: edu.au, ac.uk, edu.cn, edu.my, ac.za, ac.at, ac.nz, utm.my, ac.kr, ac.jp;
   e.g. `edu.hk`, `edu.qa`), and `discovery.keywords` / `contentPattern` for non-Latin languages (batch 9 is an example).
   `parentRelease` may stay a placeholder for this scope (S0–G1 do not read it); say so in `RESULT.md`.
2. `python3 scripts/v6-pipeline/status.py --workspace <ws> --init`.
3. Per school, one request at a time, at least 1 s apart:
   - `<slug>/public.json` = the live `https://eduaipolicy.org/api/public/v1/universities/<slug>.json`, saved unchanged.
   - `<slug>/public-tools.json` = the records of the live `https://eduaipolicy.org/api/public/v1/tools.json` whose
     `universitySlug` is the slug (a JSON list, `[]` when none). Fetch `tools.json` once and keep it as
     `public-tools-full.json`.
   - `<slug>/historical-inventory.json`: copy `batch9-20261126/tools/derive_history.py` into `<ws>/tools/` and run
     `python3 <ws>/tools/derive_history.py <ws> <slug> ...`. Record each school's record and binding counts.
4. `python3 scripts/policy-inventory-status.py --max-age-hours 168`: it currently refuses with "Knowledge entry differs
   from current frozen phase" (known since batch 3; batches 3–9 used the same `20261011-integration-v5` revision). Record
   the exact output in `RESULT.md`; do not try to fix the inventory.
5. `status.py --workspace <ws>` must show G0 complete for every school.

Firecrawl key, without printing it:
`export FIRECRAWL_API_KEY="$(grep '^FIRECRAWL_API_KEY=' .env.agents.local | cut -d= -f2-)"` (only this key).

## 4. S1: the three discovery layers

### 4.1 Mechanical layers: `v6:run`

```
UAPT_CRAWL4AI_PYTHON=… FIRECRAWL_API_KEY=… pnpm v6:run --workspace <ws>
```

Runs crawl (Crawl4AI) → Firecrawl search + map → select → firecrawl-sources → chatgpt-sources (if audits exist) →
capture → render-capture → G1. Rules from `docs/v6-pipeline.md` §2.1:

- Run it as a foreground or harness-tracked process with a long timeout. Never `nohup`, `&`, `setsid` or a detached
  terminal; never two runs on one workspace (`run/lock`).
- Read only its stdout JSON / `run/summary.json`. Do not read raw captures to find out where the batch stands.
- Rerun the same command after every change (new audits, new extra sources, dispositions, gaps). It only does what is
  missing.

### 4.2 Third layer: ChatGPT audit, with an OpenCode web audit as fallback

The pipeline's third layer is an independent web audit per school, saved as `chatgpt-audit/<abbr>.json`.

**Primary: ChatGPT in Chrome** (owner, 2026-11-28; batches 3–9 did it this way). Through the `browse` MCP (the owner's
signed-in Chrome), open ChatGPT → Projects → "eduaipolicy.org 审计" (exact name may differ slightly) → a new chat per
school, model Extra High (Pro thinking). Attach the school's `public.json` (public data only; never the private
inventory, `historical-inventory.json` or other workspace files) and the filled `CHATGPT-AUDIT.txt`, send a one-line
prompt asking it to follow the attached instructions. Several schools may run in parallel tabs; one takes ~10–25 min.
Get the JSON back from the file card (preview → "…" → copy file contents) or ask ChatGPT to print it in one code block;
check it parses and names the right university before saving. Save as `chatgpt-audit/<abbr>.json` with
`"auditor": "ChatGPT <mode> in project eduaipolicy.org 审计 via Chrome, <date>, chat <url>"`. Never type passwords,
never solve a CAPTCHA; if ChatGPT is not signed in or refuses, use the fallback.

**Fallback (and second opinion): OpenCode web audit**, done by a subagent:

- One subagent per school (Sonnet 5.5, or Opus 5.5 for hard sites), given `scripts/v6-pipeline/prompts/CHATGPT-AUDIT.txt`
  with `{NAME}`, `{EDITION}` (`QS 2026`), `{RANK}`, `{ABBR}`, `{FILE}` filled, plus the school's `public.json` as the
  attached "current public record". It may use web search, Firecrawl and Chrome.
- Output: exactly the JSON shape CHATGPT-AUDIT.txt asks for, written to `chatgpt-audit/<abbr>.json` when it is the
  third layer, or `chatgpt-audit/<abbr>.opencode.json` when ChatGPT is the third layer (then queue the official URLs only
  it named as `x` rows in `extra-sources.tsv`), plus one top-level key `"auditor": "OpenCode <model id> web audit, <date>"`. Also keep the subagent's final
  summary in `chatgpt-audit/<abbr>.notes.md`.
- This audit is a list of leads, never evidence. Its quotes are not checked by any gate; the drafter cites captures only.
  Quotes it could not copy from an opened official page must not appear (CHATGPT-AUDIT says so; repeat it in the brief).
- Then rerun `v6:run`: `chatgpt_sources.py` queues every official URL the audit named (documents, omissions, topic
  documents, tools on the school's official domains) as `c*` rows and captures them.

### 4.3 Chrome: discovery and JS pages only

Use Chrome (the `browse` MCP or Playwright) to find sources: site search, navigation menus, document libraries, policy
registers, faculty pages, and pages whose plain HTML is a JS shell (crawler-policy: fewer than ~400 text characters).
Chrome is **never evidence**. Whatever you find goes into the pipeline:

- Add the URL to `extra-sources.tsv` (`abbr<TAB>x81<TAB>language<TAB>url`, keys `x81`, `x82`, … continuing the school's
  highest x key; never reuse or renumber a key) and rerun `v6:run`, which captures it with `capture.py` (raw bytes,
  `rawSha256`, `textSha256`).
- If the plain capture is refused (401/403/406/429/503, challenge) or is a JS shell, `v6:run` stage 7 tries
  `render_capture.py` (Crawl4AI headless, robots respected; receipt `hashKind: rendered_dom`). You can also run
  `pnpm v6:render-capture --workspace <ws> abbr:key`. If that still fails, the row stays an access gap. Do not copy text
  out of Chrome into the workspace as a substitute.
- Prefer a direct document URL (the PDF, the policy register entry) over a landing page; capture both when the landing
  page carries its own rules. Expiring links (e.g. TYPO3 `securedl/sdl-<JWT>`) need the durable `fileadmin/...` path.
- G1 checks the requested URL, not the receipt's `finalUrl` (batch10-oc: an official URL redirected to a marketing
  site). Check `finalUrl` of every receipt you count as coverage; one that left the official domains is not coverage
  evidence: list it in `RESULT.md`.
- Vendor-hosted school pages (LibGuides, Canvas/Instructure, catalog vendors) stay dated gaps until the owner sets a rule;
  do not add vendor domains to `extraDomains`.
- Cloudflare email obfuscation: `capture.py` decodes `data-cfemail` before extraction. If a `.txt` still shows the
  placeholder `[email protected]`, list the capture key in `RESULT.md` as a text problem; never quote it as evidence.

### 4.4 Subagents and the controller

- **Subagents (cheap models)**: per-school web audits (§4.2), per-school source hunts with Chrome for the coverage
  checklist (§5), triage of G1's open leads into proposed dispositions. Model per task (owner, 2026-11-28; Opus only for
  coordination and hard cases):

  | Task | Model (`--model`) |
  |---|---|
  | Controller, independent coverage spot-check | `anthropic/claude-opus-5-5#high` |
  | Web audit (§4.2), Chrome source hunt | `anthropic/claude-sonnet-5-5#medium`; Opus only after a Sonnet run failed on that school (say why in `RESULT.md`) |
  | Coverage map (`coverage/<abbr>.json` draft), lead triage, listing, file checks | `anthropic/claude-haiku-5-5` |

  Never give Haiku a web audit (it must copy quotes verbatim). Start them with
  `opencode run --model <model> --title "<batchId> <abbr> <task>" --auto "<brief>"`. Give each one only its school and
  its files. Record each subagent's model in `RESULT.md`.
  A subagent may write only its own school's files: `chatgpt-audit/<abbr>.*`, `hunt/<abbr>.md` (proposed URLs), and
  proposals under `proposals/<abbr>-*.json`. It never runs `v6:run`, never edits the TSV queues, `batch.json`,
  `discovery-gaps.json` or `discovery-dispositions.json`.
- **Controller (you)**: owns `batch.json`, the TSV queues, `discovery-gaps.json`, `discovery-dispositions.json`, every
  `v6:run`, the coverage reports and `RESULT.md`. Check each subagent's claims against the workspace (a subagent that says
  it saved a file may not have: open the file).

## 5. Per-school completion standard

A school is done when all of the following hold. Record each in `coverage/<abbr>.json` (§6).

1. **Official sources only.** Every captured source is on the school's official domains (sites of `public.json`
   `officialSources` plus `extraDomains`). News coverage, third-party summaries and AI-generated pages are not sources.
   A parent body (state system, national regulator) goes in `extraDomains` only if it issues rules that bind students.
2. **Coverage of AI policy and guidance.** For each item below: at least one 200 capture with a `.txt`, or a dated gap.
   - university-wide AI policy / guidelines for students (and the teaching-staff version when it sets student rules);
   - academic integrity / misconduct rules: what counts as misconduct with AI, procedure, penalties;
   - exam and assessment regulations (incl. take-home and online exams);
   - appeals: the procedure and its deadline wording;
   - thesis / dissertation rules and AI declarations or forms (graduate school, doctoral school);
   - approved or licensed AI tools and how students get them (IT pages), incl. tools marked not approved;
   - data protection / privacy rules for AI tools;
   - research and publication guidance;
   - teaching guidance that affects students (syllabus statements, course-level rules);
   - faculty / school-level AI rules for at least the larger faculties, separate graduate honor codes, library AI
     guides (past misses: Emory's separate graduate codes, policy PDFs behind policy-register viewers, library guides).
   Prefer the newest version; capture a superseded version too when the current one points to it or differs from it.
3. **Failures are gaps, not absence.** A failed fetch, 403, challenge, login wall, timeout or unreadable PDF never means
   the policy does not exist. Write it as a dated gap: what was attempted (URL, query, method, date in UTC), what came
   back, and the next action. "Not found" is always "not found by <searches> on <date>", never "the school has no X".
4. **Language order.** Search and record in this order: English first, then Simplified Chinese, then the school's own
   language. Concretely: English queries and English official pages first; for schools that publish in Chinese, Chinese
   queries next (Simplified, and Traditional where the school writes Traditional); then queries in the school's own
   language. When a document exists in several languages, capture each version and note which one is binding (often the
   own-language one; an English translation may say it is unofficial). Coverage notes are written in English.
5. **G1 passes** on the final inputs (`gates/discovery.json` status `pass`), with no lead disposed just to pass:
   every disposition (`covered | not_material | duplicate | out_of_scope | superseded`) has a one-line note a reviewer
   can check, e.g. `"covered": "same PDF as o03"`, `"not_material": "event page, no rules"`. A prefix disposition
   (`key*`) needs a note saying what the prefix holds.

## 6. Outputs

In the workspace:

| File | Content |
|---|---|
| `batch.json` | as §3 |
| `<slug>/public.json`, `public-tools.json`, `historical-inventory.json` | G0 inputs |
| `discovery/`, `firecrawl/`, `chatgpt-audit/` | the three layers (`chatgpt-audit/<abbr>.json` with `auditor`) |
| `sources.tsv`, `firecrawl-sources.tsv`, `chatgpt-sources.tsv`, `extra-sources.tsv` | capture queues |
| `captures/<abbr>/<key>.{json,body,txt}`, `logs/capture.jsonl` | receipts with `rawSha256`, raw bytes, text |
| `discovery-gaps.json`, `discovery-dispositions.json` | typed layer gaps; lead dispositions with notes |
| `gates/discovery.json`, `run/summary.json` | G1 result on the final inputs |
| `coverage/<abbr>.json` | the §5 checklist (below) |
| `hunt/<abbr>.md` | what the Chrome hunts looked at and proposed |
| `RESULT.md` | the run record and the handover (§7) |

`coverage/<abbr>.json`:

```json
{
  "slug": "…", "abbr": "…", "checkedAt": "<UTC ISO time>",
  "officialDomains": ["…"],
  "items": [
    {"item": "ai_policy | integrity | exams | appeals | thesis | tools | privacy | research | teaching | faculty | library",
     "status": "captured | gap",
     "captureKeys": ["o01", "c04"],
     "binding": "which version is binding, when several languages exist",
     "gap": {"what": "…", "attempted": ["<url or query> (<method>, <UTC date>)"], "result": "403 | challenge | not found by … | …",
             "nextAction": "…"}}
  ],
  "languages": {"searched": ["en", "zh", "<own>"], "notes": "…"},
  "textProblems": ["<key>: why (placeholder, JS shell, scanned PDF)"]
}
```

## 7. Handover for review

End with `RESULT.md` in the workspace, opening with a status line, then: the schools and their abbr; G0 counts; every
`v6:run` round (what changed, summary result); per school: captures (200 / access gap / text gap), coverage items
captured vs gap, notable sources found only with Chrome or the web audit; every rule you were unsure about; every
deviation from this spec; the cost and models used. List these files for the reviewer:

- `RESULT.md`, `gates/discovery.json`, `run/summary.json`
- `coverage/*.json`, `discovery-gaps.json`, `discovery-dispositions.json`
- `chatgpt-audit/*.json` (+ `.notes.md`), `hunt/*.md`
- `extra-sources.tsv` (every Chrome-found row) and a sample of `captures/<abbr>/*.json` receipts

The reviewer checks: no forbidden action happened (git, release, Cloudflare, secrets), every capture came from the
scripts (receipts with hashes, no hand-made files), G1 passes on the current inputs, coverage gaps are dated and worded
as gaps, dispositions have checkable notes, and the audit layer was used as leads only.
