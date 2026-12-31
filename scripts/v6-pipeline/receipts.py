#!/usr/bin/env python3
"""S4 receipts: write <review-dir>/independent-review.json from the frozen packets and the final agent findings.

Refuses unless every school's latest findings file says accept with no blocker or fix left, and every packet
hash still matches review/manifest.json. Receipts copy each packet's requiredAcceptance exactly (presentation
evidence acceptance), plus reviewer and time. Agent review only; no human review step (AGENTS.md).

With `"review": {"mode": "none"}` in batch.json (owner rule 2026-12-28, historical batch 26 only) no reviewer runs: the packet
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
reviewer = Bt.receipt_reviewer(BATCH)
UNREVIEWED = Bt.unreviewed(BATCH)
light = Bt.light_review(BATCH)
if man['revision'] != BATCH['revision'] or set(man['schoolPacketSha256']) != {s['slug'] for s in BATCH['schools']}:
    sys.exit('Review manifest does not cover this batch and revision.')
if UNREVIEWED and (R / 'findings').is_dir() and any((R / 'findings').iterdir()):
    sys.exit('review.mode is none but review findings exist: settle them and issue a normal review receipt.')
if UNREVIEWED and any(re.search(r'review|审核|复核', str(BATCH.get('changeSummary', {}).get(k, '')), re.I) for k in ('en', 'zh')):
    sys.exit('review.mode is none: changeSummary must not mention a review.')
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
    findings_bytes = f.read_bytes()
    fd = json.loads(findings_bytes)
    if light:
        if fd.get('packetSha256') != sha:
            problems.append(f'{slug}: findings packetSha256 must match the frozen packet'); continue
        if fd.get('slug') != slug or fd.get('reviewer') != reviewer:
            problems.append(f'{slug}: findings must identify this school and the actual reviewer'); continue
        try:
            reviewed = datetime.datetime.fromisoformat(fd['reviewedAt'].replace('Z', '+00:00'))
            if reviewed.tzinfo is None:
                raise ValueError
        except (KeyError, AttributeError, ValueError):
            problems.append(f'{slug}: reviewedAt must include a time zone'); continue
        items = fd.get('findings')
        if not isinstance(items, list) or any(not isinstance(x, dict) or x.get('severity') not in ('minor', 'blocker') for x in items):
            problems.append(f'{slug}: expected a list of minor or blocker findings'); continue
    open_items = [x for x in fd.get('findings', []) if x.get('severity') in ('blocker', 'fix')]
    if fd.get('decision') != 'accept' or open_items:
        problems.append(f"{slug}: decision {fd.get('decision')} with {len(open_items)} open blocker/fix")
        continue
    req = json.loads(raw)['requiredAcceptance']
    receipts[slug] = {**req, 'reviewer': reviewer, 'reviewedAt': now}
    rounds[slug] = {'findingsSha256': hashlib.sha256(findings_bytes).hexdigest(), 'minorOpen': sum(1 for x in fd.get('findings', []) if x.get('severity') == 'minor')}
if problems:
    sys.exit('Not issuing receipts:\n' + '\n'.join(problems))
if UNREVIEWED:
    method = Bt.UNREVIEWED_METHOD
elif light:
    method = 'light review 2026-12-29'
else:
    method = (os.environ.get('RECEIPT_METHOD') or BATCH['review'].get('method') or
              'Independent agent review per school against the cited captured sources until no blocker or fix remained.')
out = {'reviewer': reviewer, 'reviewedAt': now, 'decision': 'not_reviewed' if UNREVIEWED else 'accepted', 'packetSha256': man['schoolPacketSha256'],
       'details': {'revision': man['revision'], 'method': method,
                   'findings': rounds, 'reviewPolicy': 'no independent review (AGENTS.md, owner 2026-12-28)' if UNREVIEWED else 'agent review only; no human review step (AGENTS.md Review Policy)'},
       'receipts': receipts}
(R / 'independent-review.json').write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n')
print(json.dumps({'notReviewed' if UNREVIEWED else 'accepted': len(receipts), 'reviewedAt': now}))
