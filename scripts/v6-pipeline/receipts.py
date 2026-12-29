#!/usr/bin/env python3
"""S4 receipts: write <review-dir>/independent-review.json from the frozen packets and the final agent findings.

Refuses unless every school's latest findings file says accept with no blocker or fix left, and every packet
hash still matches review/manifest.json. Receipts copy each packet's requiredAcceptance exactly (presentation
evidence acceptance), plus reviewer and time. Agent review only; no human review step (AGENTS.md).

With `"review": {"mode": "none"}` in batch.json (owner rule 2026-12-28, batch 26 on) no reviewer runs: the packet
hashes and the locale gate are still checked, and the receipt says plainly that nobody reviewed the drafts."""
import json, hashlib, pathlib, datetime, re, sys, os

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import v6batch as Bt  # noqa: E402
import gates  # noqa: E402

P, args = Bt.workspace_from_argv()
BATCH = Bt.load(P)
gates.require(P, BATCH, 'locale')  # no review receipts for a page whose /zh/ rows are not all Chinese
R = P / (args[0] if args else BATCH.get('reviewDir', 'review'))
man = json.loads((R / 'manifest.json').read_text())
now = datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')
UNREVIEWED = Bt.unreviewed(BATCH)
if UNREVIEWED and (R / 'findings').is_dir() and any((R / 'findings').iterdir()):
    sys.exit('review.mode is none but review findings exist: settle them and issue a normal review receipt.')
if UNREVIEWED and any(re.search(r'review|审核|复核', str(BATCH.get('changeSummary', {}).get(k, '')), re.I) for k in ('en', 'zh')):
    sys.exit('review.mode is none: changeSummary must not mention a review.')
reviewer = Bt.UNREVIEWED_REVIEWER if UNREVIEWED else BATCH.get('review', {}).get('reviewer', 'Claude Opus 5.5 independent agent presentation review')
receipts, problems, rounds = {}, [], {}
for slug, sha in man['schoolPacketSha256'].items():
    raw = (R / f'{slug}.json').read_bytes()
    if hashlib.sha256(raw).hexdigest() != sha:
        problems.append(f'{slug}: packet changed after freezing')
        continue
    if UNREVIEWED:
        receipts[slug] = {**json.loads(raw)['requiredAcceptance'], 'reviewer': reviewer, 'reviewedAt': now}
        continue
    f = R / 'findings' / f'{slug}.json'
    if not f.exists():
        problems.append(f'{slug}: no final findings'); continue
    fd = json.loads(f.read_text())
    open_items = [x for x in fd.get('findings', []) if x.get('severity') in ('blocker', 'fix')]
    if fd.get('decision') != 'accept' or open_items:
        problems.append(f"{slug}: decision {fd.get('decision')} with {len(open_items)} open blocker/fix")
        continue
    req = json.loads(raw)['requiredAcceptance']
    receipts[slug] = {**req, 'reviewer': reviewer, 'reviewedAt': now}
    rounds[slug] = {'findingsSha256': hashlib.sha256(f.read_bytes()).hexdigest(), 'minorOpen': sum(1 for x in fd.get('findings', []) if x.get('severity') == 'minor')}
if problems:
    sys.exit('Not issuing receipts:\n' + '\n'.join(problems))
out = {'reviewer': reviewer, 'reviewedAt': now, 'decision': 'not_reviewed' if UNREVIEWED else 'accepted', 'packetSha256': man['schoolPacketSha256'],
       'details': {'revision': man['revision'], 'method': Bt.UNREVIEWED_METHOD if UNREVIEWED else os.environ.get('RECEIPT_METHOD') or BATCH.get('review', {}).get('method') or 'Independent agent review per school against the cited captured sources until no blocker or fix remained (scripts/v6-pipeline/prompts/REVIEW-SPEC.md).',
                   'findings': rounds, 'reviewPolicy': 'no independent review (AGENTS.md, owner 2026-12-28)' if UNREVIEWED else 'agent review only; no human review step (AGENTS.md Review Policy)'},
       'receipts': receipts}
(R / 'independent-review.json').write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n')
print(json.dumps({'notReviewed' if UNREVIEWED else 'accepted': len(receipts), 'reviewedAt': now}))
