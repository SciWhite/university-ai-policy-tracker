#!/usr/bin/env python3
"""Write bilingual school briefs from frozen packets for independent presentation review.
Usage: chatgpt_brief.py --workspace <dir> [review-dir] [out-dir]. The command name is historical.
"""
import hashlib, json, pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import v6batch as Bt  # noqa: E402

P, args = Bt.workspace_from_argv()
BATCH = Bt.load(P)
R = P / (args[0] if len(args) > 0 else BATCH.get('reviewDir', 'review'))
light = Bt.light_review(BATCH)
OUT = P / (args[1] if len(args) > 1 else 'review-brief' if light else 'chatgpt-prerelease')
OUT.mkdir(exist_ok=True)
EDITION = BATCH.get('rankingEdition', 'QS 2026')
allmd = []
for school in BATCH['schools']:
    slug, rank, abbr = school['slug'], school['rank'], school['abbr']
    raw = (R / f'{slug}.json').read_bytes()
    t = json.loads(raw)['target']
    s = t['school']
    L = [f"# {s['name']} ({EDITION} {rank}) — page text to check", '',
         f"**Title:** {t['hero']['title']['en']}  ", f"**Overall scope:** {t['hero']['scope']['en']}  ",
         f"**Chinese scope:** {t['hero']['scope']['zh']}", '']
    if light:
        L += [f'Copy into findings: `"packetSha256":"{hashlib.sha256(raw).hexdigest()}"`', '']
    L.append('## Topics')
    for tp in s['topics'] + s['additionalTopics']:
        zh = t['topicSummaries'].get(tp['key'], {})
        L += ['', f"### {tp['title']} — status `{tp['status']}` ({tp.get('statusLabel', '')})",
              f"Summary: {tp['summary']}", f"Scope: {tp['scope']}", f"Chinese summary: {zh.get('zh', '')}",
              f"Chinese scope: {t['topicScopes'][tp['key']]['zh']}"]
        seen = set()
        for c in tp.get('claims', []):
            for e in c.get('evidence', []):
                q = ' '.join(e['quote'].split())
                if (q, e['url']) in seen:
                    continue
                seen.add((q, e['url']))
                L.append(f"- Quote ({e.get('title') or c.get('text')}; {e['url']}): \"{q[:700]}{'…' if len(q) > 700 else ''}\"")
    acts = t['studentActions']
    for side in ('do', 'dont'):
        L += ['', f"## {'Do' if side == 'do' else 'Don’t'}"]
        for a in acts.get(side, []):
            L.append(f"- [{a.get('kind')}] {a['text']['en'] if isinstance(a.get('text'), dict) else a.get('en') or a.get('text')} / 中文: {a['text']['zh'] if isinstance(a.get('text'), dict) else a.get('zh', '')}")
    L += ['', '## Guide evidence']
    linked = dict.fromkeys(cid for side in ('do', 'dont') for row in acts[side] for cid in row['claimIds'])
    for cid in linked:
        c = acts['claims'][cid]
        L.append(f"- {c['text']} / {c.get('summaryZh', '')} (scope: {c['scope']} / {c.get('scopeZh', '')})")
        for e in c['evidence']:
            L.append(f"  - {e['url']} — {e['quote']}")
    # Procedures (investigation / outcomes / appeal) are shown on the page as evidence rows; without them the reviewer
    # reports procedures as missing that the page does show.
    L += ['', '## Procedures (what happens after a suspected breach; each step as shown, EN and ZH, with its quotes)']
    any_step = False
    for key in ('investigation', 'outcomes', 'appeal'):
        for cid in acts.get('procedures', {}).get(key, []):
            c = acts.get('claims', {}).get(cid) or {}
            any_step = True
            L.append(f"- [{key}] {c.get('text', '')} / 中文: {c.get('summaryZh', '')} (scope: {c.get('scope', '')} / {c.get('scopeZh', '')})")
            for e in c.get('evidence', []):
                L.append(f"  - Quote ({e['url']}): \"{' '.join(e['quote'].split())[:500]}\"")
    if not any_step:
        L.append('- (none shown)')
    L += ['', '## Tools']
    for tool in t.get('tools', []):
        L.append(f"- {tool['rawToolName']}: availability `{tool['availability']}`, {tool.get('endorsementType')}. {tool.get('description', '')} How to obtain: {tool.get('howToObtain', '')} Cost: {tool.get('costToUser', '')}")
        copy = t.get('toolDisplayCopy', {}).get('zh', {}).get(tool['rawToolName'], {})
        L.append(f"  - 中文: {copy.get('description', '')} {copy.get('howToObtain', '')} {copy.get('costToUser', '')}")
        for e in tool['evidence']:
            L.append(f"  - {e['sourceUrl']} — {e['evidenceSnippet']}")
    if not t.get('tools'):
        L.append('- (none shown)')
    L += ['', '## Stated gaps (what the page says is unknown)'] + [f"- {g}" for g in t.get('gaps', [])]
    cited = {}
    for tp in s['topics'] + s['additionalTopics']:
        for c in tp.get('claims', []):
            for e in c.get('evidence', []):
                cited.setdefault(e['url'], e.get('title') or '')
    for x in t.get('sources', []):
        cited.setdefault(x.get('sourceUrl'), x.get('citationTitle') or '')
    L += ['', '## Official sources used on this page'] + [f"- {title} — {url}" for url, title in cited.items()]
    md = '\n'.join(L) + '\n'
    (OUT / f'{abbr}.md').write_text(md)
    allmd.append(md)
(OUT / 'ALL.md').write_text('\n\n---\n\n'.join(allmd))
print('briefs', len(allmd), 'bytes', len('\n'.join(allmd).encode()))
