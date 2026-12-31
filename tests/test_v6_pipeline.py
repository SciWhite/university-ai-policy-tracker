"""scripts/v6-pipeline: batch config, the discovery gate (G1), the locale gate (G3) and stage refusals.
Runs on temporary workspaces only; no network, no Crawl4AI, no Firecrawl."""
import hashlib, io, json, os, subprocess, sys, tempfile, unittest, zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
PIPE = REPO / 'scripts/v6-pipeline'
sys.path.insert(0, str(PIPE))
import v6batch as B  # noqa: E402
import gates  # noqa: E402
import capture  # noqa: E402
import readback  # noqa: E402

KEYS = B.TOPIC_KEYS


def write(path, value):
    path = Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(value if isinstance(value, str) else json.dumps(value, ensure_ascii=False))
    return path


def batch_json(**extra):
    return {'schemaVersion': 'uapt-v6-batch-v1', 'batchId': 'b-test', 'mode': 'add', 'revision': 'v6-test', 'parentRelease': 'parent',
            'schools': [{'slug': 'alpha-university', 'rank': '1', 'abbr': 'alpha', 'language': 'en'}], **extra}


def zh_input():
    return {'do': [{'text': 'Ask', 'refs': ['p1']}], 'dont': [{'text': 'Paste', 'refs': ['exam']}], 'procedures': {'appeal': ['appeal']},
            'tools': [{'rawToolName': 'Copilot'}],
            'zh': {'hero': ['阿尔法大学的 AI 使用指引', '范围'], 'topics': [['标签', '摘要', '范围']] * 9, 'do': ['先询问'], 'dont': ['不要粘贴'],
                   'tools': {'Copilot': ['说明', '获取', '费用']}, 'claimScopes': {'p1': '一门课', 'exam': '考试', 'appeal': '全校'}, 'claims': {'p1': '证据一', 'exam': '考试规定', 'appeal': '申诉'}}}


class Workspace(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.ws = Path(self.tmp.name)
        write(self.ws / 'batch.json', batch_json())
        write(self.ws / 'alpha-university/public.json', {'data': {'officialSources': [{'sourceUrl': 'https://www.alpha.edu/ai'}]}})
        self.batch = B.load(self.ws)

    def tearDown(self):
        self.tmp.cleanup()

    def receipt(self, key, url, status='200'):
        write(self.ws / 'captures/alpha' / f'{key}.json', {'key': key, 'url': url, 'status': status})


class BatchConfigTest(Workspace):
    def test_rejects_bad_mode_duplicates_and_foreign_english_only(self):
        for bad in (batch_json(mode='publish'), batch_json(schools=[batch_json()['schools'][0]] * 2), batch_json(englishOnlySlugs=['beta-university'])):
            with self.assertRaises(B.BatchError):
                B.validate(bad)

    def test_official_domains_include_declared_parent_bodies(self):
        self.batch['schools'][0]['extraDomains'] = ['parent.ac.jp']
        self.assertEqual(B.official_domains(self.batch, self.batch['schools'][0]), {'alpha.edu', 'parent.ac.jp'})


class DiscoveryGateTest(Workspace):
    def complete_layers(self):
        write(self.ws / 'discovery/alpha.json', {'pages': []})
        write(self.ws / 'firecrawl/alpha/leads.json', [{'url': 'https://alpha.edu/rules', 'candidate': True}, {'url': 'https://alpha.edu/news', 'candidate': False}])
        write(self.ws / 'chatgpt-audit/alpha.json', {'documents': [{'url': 'https://www.alpha.edu/policy.pdf'}, {'url': 'https://elsewhere.org/x'}], 'omissions': []})

    def test_pdf_redirect_to_homepage_is_a_gap_even_for_old_receipts(self):
        self.complete_layers()
        self.receipt('f01', 'https://alpha.edu/rules')
        meta = dict(url='https://www.alpha.edu/policy.pdf', finalUrl='https://www.alpha.edu/',
                    contentType='text/html', status='200', kind='html')
        write(self.ws / 'captures/alpha/c01.json', meta)
        report, failures = gates.discovery_gate(self.ws, self.batch)
        self.assertFalse(failures)  # a typed gap resolves discovery, never counts as usable evidence
        self.assertEqual(report['alpha']['captured'], 1)
        self.assertEqual(report['alpha']['textGap'], 1)
        self.assertEqual(report['alpha']['textGaps'], ['c01'])
        raw = write(self.ws / 'c01.body', '<html>University homepage</html>')
        meta['url'] = 'https://alpha.edu/Policy.PDF?download=1'
        txt = self.ws / 'c01.txt'
        capture.extract(meta, raw, txt, 'text/html')
        self.assertEqual(meta['textError']['type'], 'pdf_returned_html')
        self.assertFalse(txt.exists())
        self.assertIsNone(B.capture_text_error(dict(url=meta['url'], kind='pdf', status='200')))
        self.assertIsNone(B.capture_text_error(dict(url='https://alpha.edu/?q=a.pdf', kind='html', status='200')))

    def test_rendered_html_does_not_inherit_an_unrelated_pdf_gap(self):
        import render_capture
        old = {'url': 'https://alpha.edu/rules', 'textError': {'type': 'empty_text'}}
        self.assertIsNone(render_capture.rendered_pdf_gap(old))
        self.assertEqual(old['textError']['type'], 'empty_text')
        for pdf in [dict(old, url='https://alpha.edu/Rules.PDF?x=1'), dict(old, contentType='application/pdf')]:
            self.assertEqual(render_capture.rendered_pdf_gap(pdf)['type'], 'pdf_returned_html')

    def test_checked_at_from_cited_receipts_only(self):
        dates = ['2026-11-01T12:00:00+02:00', '2026-11-01T10:01:00.010Z']
        self.assertEqual(B.latest_retrieval(dates), dates[1])
        with self.assertRaises(ValueError):
            B.latest_retrieval(['2026-11-01'])
        with self.assertRaises(ValueError):
            B.latest_retrieval([])

    def test_missing_layer_fails_until_gap_recorded(self):
        report, failures = gates.discovery_gate(self.ws, self.batch)
        self.assertEqual(len([f for f in failures if 'discovery missing' in f]), 3)
        write(self.ws / 'discovery-gaps.json', {'alpha': {'crawl': 'robots disallow', 'firecrawl': 'quota', 'chatgpt': 'project unavailable'}})
        self.assertEqual(gates.discovery_gate(self.ws, self.batch)[1], [])

    def test_every_official_lead_is_captured_or_disposed(self):
        self.complete_layers()
        _, failures = gates.discovery_gate(self.ws, self.batch)
        self.assertEqual(sorted(f.rsplit(' ', 1)[-1] for f in failures), ['https://alpha.edu/rules', 'https://www.alpha.edu/policy.pdf'])
        self.receipt('c01', 'https://alpha.edu/policy.pdf', status='403')  # an access gap resolves the lead
        write(self.ws / 'discovery-dispositions.json', {'alpha': {'https://alpha.edu/rules*': {'disposition': 'not_material', 'note': 'library rules'}}})
        report, failures = gates.discovery_gate(self.ws, self.batch)
        self.assertEqual(failures, [])
        self.assertEqual((report['alpha']['accessGap'], report['alpha']['disposed']), (1, 1))

    def test_disposition_needs_a_known_reason_and_note(self):
        self.complete_layers()
        write(self.ws / 'discovery-dispositions.json', {'alpha': {'https://alpha.edu/rules': {'disposition': 'skip'}}})
        with self.assertRaises(B.BatchError):
            gates.discovery_gate(self.ws, self.batch)

    def test_queued_row_without_receipt_fails(self):
        write(self.ws / 'discovery-gaps.json', {'alpha': {'crawl': 'x', 'firecrawl': 'y', 'chatgpt': 'z'}})
        write(self.ws / 'sources.tsv', 'alpha\to01\ten\thttps://www.alpha.edu/ai\n')
        self.assertIn('queued capture o01', gates.discovery_gate(self.ws, self.batch)[1][0])

    def test_require_refuses_changed_inputs(self):
        write(self.ws / 'discovery-gaps.json', {'alpha': {'crawl': 'x', 'firecrawl': 'y', 'chatgpt': 'z'}})
        self.assertEqual(gates.run_gate('discovery', self.ws, self.batch)['status'], 'pass')
        gates.require(self.ws, self.batch, 'discovery')
        self.receipt('o01', 'https://www.alpha.edu/ai')
        with self.assertRaisesRegex(B.BatchError, 'Inputs changed'):
            gates.require(self.ws, self.batch, 'discovery')

    def test_build_view_refuses_before_discovery_gate(self):
        result = subprocess.run([sys.executable, str(PIPE / 'build_view.py'), '--workspace', str(self.ws)], capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Gate discovery has not passed', result.stderr)


class LocaleGateTest(Workspace):
    def test_linked_scopes_are_required_in_chinese(self):
        inp = zh_input()
        del inp['zh']['claimScopes']['appeal']
        self.assertIn('zh.claimScopes missing appeal', gates.input_locale_problems(inp))
        view = {'studentActions': {'procedures': {'appeal': ['x']}, 'claims': {'x': {'summaryZh': '申请'}}}}
        self.assertIn('evidence row has no scopeZh: x', gates.view_locale_problems(view))


    def test_complete_input_passes(self):
        self.assertEqual(gates.input_locale_problems(zh_input()), [])

    def test_missing_zh_claim_and_english_text_fail(self):
        inp = zh_input(); del inp['zh']['claims']['appeal']; inp['zh']['do'] = ['Ask first']
        self.assertEqual(gates.input_locale_problems(inp), ['zh.do must translate every do item', 'zh.claims missing appeal (the /zh/ evidence row would show English)'])

    def test_gate_covers_inputs_and_views_and_exempts_declared_english_only(self):
        write(self.ws / 'inputs/alpha.json', zh_input())
        result = gates.run_gate('locale', self.ws, self.batch)
        self.assertEqual(result['status'], 'fail')
        self.assertIn('alpha: view.json missing (run finalize)', result['failures'])
        batch = json.loads((self.ws / 'batch.json').read_text()); batch['englishOnlySlugs'] = ['alpha-university']
        write(self.ws / 'batch.json', batch)
        self.assertEqual(gates.run_gate('locale', self.ws, B.load(self.ws))['status'], 'pass')


class StageTest(Workspace):
    def test_firecrawl_marks_candidates_and_caps_the_queue(self):
        d = self.ws / 'firecrawl/alpha'
        write(d / 'search-1.json', {'data': {'web': [{'url': f'https://alpha.edu/ai-policy-{i}', 'title': 'Generative AI policy for students'} for i in range(3)] +
                                    [{'url': 'https://other.org/ai-policy', 'title': 'AI policy'}, {'url': 'https://alpha.edu/news/ai', 'title': 'AI news'}]}})
        result = subprocess.run([sys.executable, str(PIPE / 'firecrawl_sources.py'), '--workspace', str(self.ws), '--cap', '2'], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        leads = json.loads((d / 'leads.json').read_text())
        self.assertEqual(sum(l['candidate'] for l in leads), 3)
        self.assertEqual(len((self.ws / 'firecrawl-sources.tsv').read_text().splitlines()), 2)
        _, failures = gates.discovery_gate(self.ws, self.batch)
        self.assertEqual(len([f for f in failures if 'neither captured nor disposed' in f]), 3)

    def test_chatgpt_sources_keeps_official_domains_only(self):
        write(self.ws / 'chatgpt-audit/alpha.json', {'documents': [{'url': 'https://alpha.edu/a.pdf'}, {'url': 'https://news.example.com/x'}], 'omissions': [{'url': 'https://www.alpha.edu/ai'}]})
        self.receipt('o01', 'https://www.alpha.edu/ai')
        subprocess.run([sys.executable, str(PIPE / 'chatgpt_sources.py'), '--workspace', str(self.ws)], check=True, capture_output=True)
        self.assertEqual((self.ws / 'chatgpt-sources.tsv').read_text(), 'alpha\tc01\ten\thttps://alpha.edu/a.pdf\n')

    def test_select_sources_numbers_keys_per_school(self):
        write(self.ws / 'discovery/alpha.json', {'pages': [{'url': 'https://alpha.edu/genai', 'success': True, 'aiHits': 9}], 'pdfLinks': {'https://alpha.edu/rules.pdf': {}}})
        subprocess.run([sys.executable, str(PIPE / 'select_sources.py'), '--workspace', str(self.ws)], check=True, capture_output=True)
        rows = [l.split('\t')[1] for l in (self.ws / 'sources.tsv').read_text().splitlines()]
        self.assertEqual(rows, ['o01', 'd02', 'p03'])

    def test_capture_text_extraction(self):
        self.assertEqual(capture.html_lines(b'<html><script>x()</script><p>One</p><li>Two  words</li></html>'), 'One\nTwo words\n')
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w') as z:
            z.writestr('word/document.xml', '<w:document><w:p><w:r><w:t>Rule &amp; one</w:t></w:r></w:p><w:p><w:r><w:t>Two</w:t></w:r></w:p></w:document>')
        self.assertEqual(capture.docx_lines(buf.getvalue()), 'Rule & one\nTwo\n')

    def test_capture_decodes_cloudflare_obfuscated_emails(self):
        enc = '5a323f362a1a3b362a323b743f3e2f'  # help@alpha.edu, key 0x5a
        page = (f'<p>Email <a href="/cdn-cgi/l/email-protection" class="__cf_email__" data-cfemail="{enc}">[email&#160;protected]</a> now.</p>'
                f'<p><a href="/cdn-cgi/l/email-protection#{enc}"><span class="__cf_email__" data-cfemail="{enc}">[email&#160;protected]</span></a></p>'
                f'<p><a href="/cdn-cgi/l/email-protection#{enc}">Contact us</a></p>'
                '<p><span data-cfemail="zz">[email&#160;protected]</span></p>')
        text = capture.html_lines(page.encode())
        self.assertEqual(text.splitlines()[:3], ['Email help@alpha.edu now.', 'help@alpha.edu', 'Contact us'])
        self.assertEqual(len(capture.CF_EMAIL_PLACEHOLDER.findall(text)), 1, 'a malformed encoding stays visible, never guessed')
        self.assertIsNone(capture.cf_decode('5a'))

    def test_status_reports_g0_inputs_and_next_step(self):
        sys.path.insert(0, str(PIPE))
        import status
        report = status.status(self.ws, self.batch)
        self.assertIn('G0 alpha: alpha-university/public-tools.json missing', report['problems'])
        self.assertTrue(report['next'].startswith('Provide the G0 inputs'))


class ReviewReceiptTest(Workspace):
    packet = json.dumps({'requiredAcceptance': {'scope': 'presentation_only'}, 'target': {
        'school': {'name': 'Alpha', 'topics': [], 'additionalTopics': []},
        'hero': {'title': {'en': 'Guide'}, 'scope': {'en': 'Students', 'zh': '学生'}},
        'studentActions': {'do': [], 'dont': []}}})
    light = {'mode': 'independent', 'reviewer': 'claude-sonnet-5-6 medium'}
    accepted = dict(slug='alpha-university', reviewer=light['reviewer'], decision='accept',
                    packetSha256=hashlib.sha256(packet.encode()).hexdigest(),
                    reviewedAt='2026-12-29T11:00:00Z', findings=[{'severity': 'minor', 'problem': 'Two topic gaps'}])

    def receipts(self, review, change='Added V6 pages.', tamper=False, findings=None, batch_id="batch26-20261228", packet=packet):
        write(self.ws / 'batch.json', batch_json(batchId=batch_id, review=review, changeSummary={'en': change, 'zh': '新增页面。'}))
        write(self.ws / 'review/alpha-university.json', packet + (' ' if tamper else ''))
        write(self.ws / 'review/manifest.json', {'revision': 'v6-test', 'schoolPacketSha256': {
            'alpha-university': hashlib.sha256(packet.encode()).hexdigest()}})
        if findings: write(self.ws / 'review/findings/alpha-university.json', findings)
        code = ("import sys,runpy; sys.path.insert(0, %r); import gates; gates.require=lambda *a, **k: None; "
                "sys.argv=['receipts.py','--workspace',%r]; runpy.run_path(%r, run_name='__main__')"
                % (str(PIPE), str(self.ws), str(PIPE / 'receipts.py')))
        return subprocess.run([sys.executable, '-c', code], capture_output=True, text=True)

    def test_none_mode_says_not_reviewed(self):
        run = self.receipts({'mode': 'none'})
        self.assertEqual(run.returncode, 0, run.stderr)
        out = json.loads((self.ws / 'review/independent-review.json').read_text())
        self.assertEqual(out['decision'], 'not_reviewed')
        self.assertEqual(out['receipts']['alpha-university']['reviewer'], B.UNREVIEWED_REVIEWER)

    def test_none_mode_refuses_changed_packets_review_claims_and_open_findings(self):
        self.assertNotEqual(self.receipts({'mode': 'none'}, tamper=True).returncode, 0)
        self.assertNotEqual(self.receipts({'mode': 'none'}, change='Added agent-reviewed pages.').returncode, 0)
        self.assertNotEqual(self.receipts({'mode': 'none'}, findings={'decision': 'reject'}).returncode, 0)

    def test_new_receipts_require_a_mode_and_an_actual_reviewer_only_when_reviewed(self):
        self.assertFalse(B.unreviewed(batch_json()), 'old packages read as before')
        for config in [None, {}, {'reviewer': 'Gemini'}, {'mode': 'skip'}, {'mode': 'none', 'reviewer': 'Gemini'},
                       {'mode': 'independent'}, {'mode': 'independent', 'reviewer': ' '},
                       {'mode': 'independent', 'reviewer': B.UNREVIEWED_REVIEWER}]:
            with self.subTest(config=config):
                self.assertIn('review.mode', self.receipts(config, batch_id='batch28').stderr)
        self.assertIn('no final findings', self.receipts({'mode': 'independent', 'reviewer': 'Gemini'}, batch_id='batch28').stderr)

    def test_only_historical_batch_26_allows_none(self):
        none, reviewed = {'mode': 'none'}, {'mode': 'independent', 'reviewer': 'Gemini'}
        self.assertIn('wrong review.mode', self.receipts(reviewed, batch_id='batch26').stderr)
        for batch_id in ('batch25', 'batch27', 'batch28-20261229', 'Batch_36', 'combined-schools'):
            self.assertIn('wrong review.mode', self.receipts(none, batch_id=batch_id).stderr)
        with self.assertRaises(SystemExit):
            B.receipt_reviewer(batch_json(batchId='batch26', mode='update', review=none))
        run = self.receipts(reviewed, batch_id='batch27-20261228', findings={'decision': 'accept'})
        self.assertEqual(run.returncode, 0, run.stderr)
        out = json.loads((self.ws / 'review/independent-review.json').read_text())
        self.assertEqual((out['decision'], out['reviewer']), ('accepted', 'Gemini'))


    def test_light_review_rejects_accept_after_packet_and_manifest_regenerated(self):
        changed = self.packet.replace('Students', 'Staff')
        run = self.receipts(self.light, batch_id='batch28', findings=self.accepted, packet=changed)
        self.assertNotEqual(run.returncode, 0)
        self.assertIn('packetSha256', run.stderr)
        self.assertFalse((self.ws / 'review/independent-review.json').exists())

    def test_light_review_rejects_findings_without_packet_hash(self):
        findings = self.accepted.copy()
        del findings['packetSha256']
        run = self.receipts(self.light, batch_id='batch28', findings=findings)
        self.assertNotEqual(run.returncode, 0)
        self.assertIn('packetSha256', run.stderr)
        self.assertFalse((self.ws / 'review/independent-review.json').exists())

    def test_light_review_brief_shows_frozen_packet_hash(self):
        write(self.ws / 'batch.json', batch_json(batchId='batch28', review=self.light))
        write(self.ws / 'review/alpha-university.json', self.packet)
        subprocess.run([sys.executable, PIPE / 'chatgpt_brief.py', '--workspace', self.ws], check=True, capture_output=True)
        line = f'"packetSha256":"{self.accepted["packetSha256"]}"'
        for name in ('alpha.md', 'ALL.md'):
            self.assertIn(line, (self.ws / 'review-brief' / name).read_text())

    def test_light_review_requires_school_reviewer_and_no_blockers(self):
        config, accepted = self.light, self.accepted
        for change in [dict(slug='wrong-school'), dict(reviewer=''), dict(reviewer='other-model'),
                       dict(reviewedAt='not a date'), dict(decision='reject'), dict(findings=None),
                       *[dict(findings=[{'severity': severity}]) for severity in ('blocker','fix','unknown')]]:
            with self.subTest(change=change):
                run = self.receipts(config, batch_id='batch28', findings={**accepted, **change})
                self.assertNotEqual(run.returncode, 0)
                self.assertFalse((self.ws / 'review/independent-review.json').exists())
        self.assertIn('packet changed', self.receipts(config, batch_id='batch28', findings=accepted, tamper=True).stderr)
        run = self.receipts(config, batch_id='batch28', findings=accepted)
        self.assertEqual(run.returncode, 0, run.stderr)
        out = json.loads((self.ws / 'review/independent-review.json').read_text())
        self.assertEqual((out['decision'], out['reviewer']), ('accepted', config['reviewer']))
        self.assertEqual(out['details']['method'], 'light review 2026-12-29')
        self.assertEqual(out['details']['findings']['alpha-university']['minorOpen'], 1)

    def test_same_drafter_at_another_effort_is_not_independent(self):
        config = {'mode': 'independent', 'reviewer': 'claude-sonnet-5-6 medium'}
        batch = batch_json(batchId='batch28', review=config, drafter='claude-sonnet-5-6 high')
        with self.assertRaisesRegex(SystemExit, 'different models'):
            B.receipt_reviewer(batch)
        batch['schools'][0]['drafter'] = 'other-model'
        self.assertEqual(B.receipt_reviewer(batch), config['reviewer'])


class DraftBundleTest(Workspace):
    def test_draft_states_and_tool_language_follow_evidence(self):
        import runpy
        prepare = runpy.run_path(str(REPO / 'scripts/prepare-v6-local-bundle.py'))['prepare']
        text = 'Acceso para estudiantes'
        sha = hashlib.sha256(text.encode()).hexdigest()
        write(self.ws / 'source.txt', text)
        source = dict(sourceId='s', title='Acceso', language='es', url='https://alpha.edu/es',
                      rawFile='source.txt', textFile='source.txt', rawSha256=sha, textSha256=sha)
        evidence = dict(sourceId='s', evidenceId='e', quote=text, quoteSha256=sha, sourceUrl=source['url'],
                        lineStart=1, lineEnd=1, charStart=0, charEnd=len(text))
        tool = dict(rawToolName='Copilot', tool='microsoft_copilot', evidenceIds=['e'], endorsementType='not_specified')
        claim = dict(claimId='p1', claimType='teaching', auditStatus='VERIFIED', originalClaimText='Original',
                     suggestedClaimEn='Draft', useDraftReplacement=True, evidenceIds=['e'], checkedAt='2026-12-29T00:00:00Z')
        gap = dict(key='exams', status='unclear', evidenceIds=[], evidenceGap='No exam guidance located.')
        bundle = dict(schemaVersion='uapt-private-repaired-evidence-bundle-v1', slug='alpha-university',
                      publicationApproved=False, agentReviewStatus='needs_review', sources=[source], evidenceBindings=[evidence],
                      originalObjects=[], publicClaims=[claim], draftRules=[], studentDimensions=[gap], analysisDimensions=[],
                      remainingRecordKeys=[], tools=[tool], gaps=[])
        mapping = dict(slug=bundle['slug'], name='Alpha', checkedAt=claim['checkedAt'], revision='local',
                       tools=[tool], hero={}, topics={'exams': dict(sourceStatus='unclear', displayStatus='unclear',
                                                                   title={'en':'Exams'}, statusLabel={'en':'Unknown'})})
        write(self.ws / 'manifest.json', {'files': {}})
        def build():
            path = write(self.ws / 'outputs/bundle.json', bundle)
            mapping['sourceBundleSha256'] = B.sha256_file(path)
            return prepare(self.ws, mapping)
        v = build()
        self.assertEqual(v['school']['reviewedClaimCount'], 0)
        self.assertEqual(v['school']['topics'][0]['evidenceGap'], gap['evidenceGap'])
        self.assertEqual(v['claims'][0]['claimText'], 'Draft')
        self.assertEqual(v['tools'][0]['sourceLanguage'], 'es')
        for row in [v['claims'][0], v['tools'][0], v['tools'][0]['evidence'][0]]:
            self.assertEqual(row['reviewState'], 'needs_review')
        gap['evidenceGap'] = ''
        with self.assertRaises(AssertionError):
            build()
        gap.update(evidenceGap='Missing', status='allowed')
        mapping['topics']['exams'].update(sourceStatus='allowed', displayStatus='allowed')
        with self.assertRaises(AssertionError):
            build()


class ReadbackSourceMetadataTest(unittest.TestCase):
    """readback.py source-metadata rule, on wuhan-university (batch 6): its 4 displayed official sources are fetch_failed
    gaps, so its pages render 0 blocks although the school has metadata documents for other URLs."""
    SLUG = 'wuhan-university'
    GAPS = ['https://aix.whu.edu.cn/', 'https://oldwww.lib.whu.edu.cn/webfile/category/1104.html',
            'https://oldwww.lib.whu.edu.cn/webfile/category/1105.html', 'https://oldwww.lib.whu.edu.cn/webfile/category/AI_navigator.html']
    DOCS = ['https://uc.whu.edu.cn/info/1520/128641.htm', 'https://info.whu.edu.cn/info/1452/5373.htm']
    META = {'schools': {SLUG: [{'url': u} for u in DOCS]},
            'gaps': {SLUG: [{'url': u, 'reason': 'fetch_failed', 'detail': 'HTTP 403', 'checkedOn': '2026-11-22'} for u in GAPS]}}

    def html(self, urls, blocks=0):
        cards = ''.join(f'<a href="{u}" target="_blank" rel="noopener noreferrer" data-analytics-entity-slug="{self.SLUG}">x</a>' for u in urls)
        return '<main class="policy-v6">' + cards + '<div class="policy-v6-sourceMeta"></div>' * blocks + '</main>'

    def errors(self, urls, blocks=0, meta=None):
        meta = meta or self.META
        row = {'status': 200, 'v6Layout': True, 'applicationError': False, **readback.source_cards(self.html(urls, blocks), self.SLUG, meta)}
        return [p for p in (f'/universities/{self.SLUG}', f'/zh/universities/{self.SLUG}', f'/fr/universities/{self.SLUG}') if readback.row_error(p, row, meta)]

    def test_all_fetch_failed_cards_expect_no_blocks(self):
        row = readback.source_cards(self.html(self.GAPS), self.SLUG, self.META)
        self.assertEqual(row, {'sourceCards': 4, 'expectedSourceMetadata': 0, 'fetchFailedSourceCards': 4, 'renderedSourceMetadata': 0})
        self.assertEqual(self.errors(self.GAPS), [])
        cards = ['https://www.aix.whu.edu.cn', 'https://oldwww.lib.whu.edu.cn/webfile/category/1104.html/'] + self.GAPS[2:]
        self.assertEqual(readback.source_cards(self.html(cards), self.SLUG, self.META)['fetchFailedSourceCards'], 4)  # same key as v6SourceUrlKey

    def test_attempt_20_row_without_the_count_still_fails(self):
        old = {'status': 200, 'sourceCards': 4, 'expectedSourceMetadata': 0, 'renderedSourceMetadata': 0, 'v6Layout': True, 'applicationError': False}
        self.assertTrue(readback.row_error(f'/universities/{self.SLUG}', old, self.META))

    def test_missing_blocks_are_still_caught(self):
        self.assertEqual(len(self.errors([])), 3)  # no cards found at all
        self.assertEqual(len(self.errors(self.GAPS[:3] + ['https://aix.whu.edu.cn/other'])), 3)  # one card is neither documented nor a gap
        self.assertEqual(len(self.errors(self.GAPS + self.DOCS[:1])), 3)  # a documented card without its block
        self.assertEqual(len(self.errors(self.GAPS, blocks=1)), 3)  # a block nobody expects
        self.assertEqual(self.errors(self.GAPS + self.DOCS[:1], blocks=1), [])

    def test_only_fetch_failed_gaps_count(self):
        other = {'schools': self.META['schools'], 'gaps': {self.SLUG: [{'url': u, 'reason': 'not_official'} for u in self.GAPS]}}
        self.assertEqual(len(self.errors(self.GAPS, meta=other)), 3)
        both = {'schools': {self.SLUG: [{'url': u} for u in self.DOCS + self.GAPS[:1]]}, 'gaps': self.META['gaps']}
        self.assertEqual(len(self.errors(self.GAPS, meta=both)), 3)  # a documented URL needs its block even if also listed as a gap
        self.assertEqual(self.errors(self.GAPS, meta={'schools': {}, 'gaps': {}}), [])  # no documents: nothing expected, as before


if __name__ == '__main__':
    unittest.main()
