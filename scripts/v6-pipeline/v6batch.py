"""Shared batch configuration for the V6 pipeline (docs/v6-pipeline.md).

A batch is a workspace directory (normally `.local/policy-v6/<batchId>/`, never committed) that
holds data only: batch.json, per-school inputs, captures, discovery leads, reviews, receipts.
Every script lives in scripts/v6-pipeline/ and reads the workspace from `--workspace <dir>` or
UAPT_V6_WORKSPACE. Nothing batch-specific is hard-coded in a script any more (2026-11-21 audit:
112 per-batch copies, 9 host-release.py forks).
"""
import hashlib, json, os, re, sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote, urlsplit

SCHEMA = 'uapt-v6-batch-v1'
REPO = Path(__file__).resolve().parents[2]
SLUG = re.compile(r'^[a-z0-9][a-z0-9-]{1,120}$')
ABBR = re.compile(r'^[a-z0-9][a-z0-9-]{0,30}$')
TOPIC_KEYS = ['coursework', 'exams', 'disclosure', 'privacy_data', 'approved_tools', 'research_publication',
              'academic_integrity', 'teaching_guidance', 'security_procurement']

def capture_text_error(meta):
    """Classify old receipts too, without rewriting their hashes."""
    if meta.get('textError'):
        return meta['textError']
    path = unquote(urlsplit(meta.get('url', '')).path).lower().rstrip('/')
    if (meta.get('kind') == 'html' and
            (path.endswith('.pdf') or meta.get('contentType', '').lower().startswith('application/pdf'))):
        return {'type': 'pdf_returned_html', 'detail': 'Expected a PDF but received HTML'}


def latest_retrieval(timestamps):
    """Compare actual instants and keep the exact selected receipt value."""
    def instant(value):
        dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
        if dt.tzinfo is None:
            raise ValueError('retrievedAt requires a timezone')
        return dt
    return max(timestamps, key=instant)


# Discovery vocabulary (union of the three 2026-11 batches); batch.json may add more.
DEFAULT_KEYWORDS = [
    "artificial-intelligence", "artificial intelligence", "generative", "genai", "gen-ai", "chatgpt", "copilot", "ai-tools", "ai tools",
    "academic-integrity", "academic integrity", "integrity", "plagiarism", "misconduct", "assessment", "exam",
    "kunstliche", "künstliche", "ki-", "generative-ki", "kunstig", "intelligens", "人工智能", "生成式", "大模型", "学术",
    "kecerdasan", "inteligencia", "integridad", "intelligenza", "integrita", "kunstmatige", "generatieve", "fraude", "artificiell",
    "generativ", "fusk", "intelligence-artificielle", "intelligence artificielle", "ia-generative", "plagiat", "intel·ligència",
    "intelligencia-artificial", "integritat", "생성형", "인공지능", "연구윤리", "生成ai", "人工知能", "生成系", "kunstmatige-intelligentie", "ai"]
DEFAULT_CONTENT_PATTERN = (
    r"generative ai|genai|gen ai|chatgpt|copilot|large language model|artificial intelligence|\bAI\b|"
    r"künstliche intelligenz|generative ki|\bKI\b|kunstig intelligens|generativ ai|人工智能|生成式|大模型|"
    r"kecerdasan buatan|inteligencia artificial|\bIA\b|intelligenza artificiale|kunstmatige intelligentie|generatieve ai|"
    r"artificiell intelligens|intelligence artificielle|IA générative|\bIAG\b|intel·ligència artificial|生成AI|生成系AI|人工知能|생성형|인공지능")
# Capture queues (abbr, key, language, url); gates.py requires a receipt for every row.
QUEUE_FILES = ('sources.tsv', 'chatgpt-sources.tsv', 'firecrawl-sources.tsv', 'extra-sources.tsv')
DEFAULT_MULTI_SUFFIXES = ["edu.au", "ac.uk", "edu.cn", "edu.my", "ac.za", "ac.at", "ac.nz", "utm.my", "ac.kr", "ac.jp"]


class BatchError(Exception):
    pass


def workspace_from_argv(argv=None):
    """Pop `--workspace <dir>` from argv (or use UAPT_V6_WORKSPACE); returns (workspace, remaining args)."""
    argv = list(sys.argv[1:] if argv is None else argv)
    ws = os.environ.get('UAPT_V6_WORKSPACE')
    if '--workspace' in argv:
        i = argv.index('--workspace'); ws = argv[i + 1]; del argv[i:i + 2]
    if not ws:
        raise BatchError('Pass --workspace <batch dir> or set UAPT_V6_WORKSPACE')
    return Path(ws).resolve(), argv


def load(workspace):
    ws = Path(workspace).resolve()
    path = ws / 'batch.json'
    if not path.is_file():
        raise BatchError('No batch.json in ' + str(ws) + ' (start from scripts/v6-pipeline/batch.example.json)')
    batch = json.loads(path.read_text())
    validate(batch)
    batch['_workspace'] = ws
    return batch


def validate(batch):
    if batch.get('schemaVersion') != SCHEMA:
        raise BatchError('batch.json schemaVersion must be ' + SCHEMA)
    for key in ('batchId', 'revision'):
        if not isinstance(batch.get(key), str) or not batch[key]:
            raise BatchError('batch.json needs ' + key)
    if batch.get('mode') not in ('add', 'update'):
        raise BatchError('batch.json mode must be "add" (new V6 schools) or "update" (page-only update of V6 schools)')
    schools = batch.get('schools')
    if not isinstance(schools, list) or not schools:
        raise BatchError('batch.json needs a non-empty schools list')
    seen_slug, seen_abbr = set(), set()
    for s in schools:
        if not SLUG.match(s.get('slug', '')) or not ABBR.match(s.get('abbr', '')) or not s.get('language') or not str(s.get('rank', '')):
            raise BatchError('Each school needs slug, abbr, rank and language: ' + json.dumps(s)[:200])
        if s['slug'] in seen_slug or s['abbr'] in seen_abbr:
            raise BatchError('Duplicate school: ' + s['slug'])
        seen_slug.add(s['slug']); seen_abbr.add(s['abbr'])
    english_only = batch.get('englishOnlySlugs', [])
    if not set(english_only) <= seen_slug:
        raise BatchError('englishOnlySlugs must be schools of this batch')
    return batch


UNREVIEWED_REVIEWER = 'None (not independently reviewed; automatic gates only)'
UNREVIEWED_METHOD = ('No independent review (owner rule 2026-12-28, AGENTS.md): packet hashes and the quote, hash, locale and '
                     'assembly gates were checked; nobody compared the meaning with the sources a second time.')


def unreviewed(batch):
    """True for a batch released without independent review: batch.json review.mode "none"."""
    mode = (batch.get('review') or {}).get('mode', 'independent')
    if mode not in ('independent', 'none'):
        raise SystemExit(f'batch.json review.mode must be "independent" or "none", not {mode!r}')
    return mode == 'none'


def draft_batch_number(batch):
    match = re.match(r'^batch[-_]?(\d+)(?:[-_]|$)', batch['batchId'], re.I)
    return int(match[1]) if match and batch['mode'] == 'add' else None


def light_review(batch):
    number = draft_batch_number(batch)
    return batch['mode'] == 'add' and (number is None or number >= 28)


def receipt_reviewer(batch):
    """Only new receipts require explicit configuration. Legacy readers still use unreviewed()."""
    review = batch.get('review')
    if not isinstance(review, dict) or 'mode' not in review:
        raise SystemExit('batch.json requires explicit review.mode for new receipts')
    none = unreviewed(batch)
    number = draft_batch_number(batch)
    if none != (number == 26):
        raise SystemExit(f"{batch['batchId']}: wrong review.mode (only historical batch 26 uses none)")
    if none:
        if 'reviewer' in review:
            raise SystemExit('review.mode none must omit review.reviewer')
        return UNREVIEWED_REVIEWER
    name = review.get('reviewer')
    if not isinstance(name, str) or not name.strip() or name.strip().lower() in ('none', 'not_reviewed', UNREVIEWED_REVIEWER.lower()):
        raise SystemExit('review.mode independent requires an explicit review.reviewer')
    # The same model at a different effort is still the same model.
    def model(label):
        return re.sub(r'\s+(low|medium|high|xhigh)$', '', label.strip().lower())
    for school in batch['schools']:
        drafter = school.get('drafter') or batch.get('drafter')
        if drafter and model(drafter) == model(name):
            raise SystemExit(f"{school['slug']}: drafter and reviewer must use different models")
    return name.strip()


def schools(batch, only=()):
    only = set(only)
    return [s for s in batch['schools'] if not only or s['abbr'] in only or s['slug'] in only]


def by_abbr(batch):
    return {s['abbr']: s for s in batch['schools']}


def site(host, suffixes=None):
    host = (host or '').lower().removeprefix('www.'); parts = host.split('.')
    for m in suffixes or DEFAULT_MULTI_SUFFIXES:
        if host.endswith('.' + m) or host == m:
            return '.'.join(parts[-(m.count('.') + 2):])
    return '.'.join(parts[-2:])


def norm(url):
    from urllib.parse import urlsplit
    s = urlsplit(url.strip())
    return (s.hostname or '').lower().removeprefix('www.') + s.path.rstrip('/') + (('?' + s.query) if s.query else '')


def queued_urls(ws, abbr):
    """Normalized URLs already queued for a school in any capture queue (so no lead is queued twice)."""
    out = set()
    for name in QUEUE_FILES:
        path = Path(ws) / name
        for line in path.read_text().splitlines() if path.is_file() else []:
            parts = line.split('\t')
            if len(parts) >= 4 and parts[0] == abbr:
                out.add(norm(parts[3]))
    return out


def multi_suffixes(batch):
    return DEFAULT_MULTI_SUFFIXES + list(batch.get('discovery', {}).get('multiPartSuffixes', []))


def official_domains(batch, school):
    """Sites of the school's current official sources, plus declared parent bodies (batch.json extraDomains)."""
    ws = batch['_workspace']
    pub = json.loads((ws / school['slug'] / 'public.json').read_text())['data']
    from urllib.parse import urlsplit
    suffixes = multi_suffixes(batch)
    return {site(urlsplit(s['sourceUrl']).hostname, suffixes) for s in pub['officialSources']} | set(school.get('extraDomains', []))


def sha256_file(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def tree_digest(paths):
    """One SHA256 over (relative path, file hash) pairs; changes when any input changes."""
    h = hashlib.sha256()
    for rel, digest in sorted(paths):
        h.update(f'{rel}\0{digest}\n'.encode())
    return h.hexdigest()


def now():
    return datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')


def write_json(path, value):
    path = Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def gate_path(ws, name):
    return Path(ws) / 'gates' / f'{name}.json'


def read_gate(ws, name):
    path = gate_path(ws, name)
    return json.loads(path.read_text()) if path.is_file() else None
