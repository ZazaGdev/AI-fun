import datetime as dt
import glob
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'api-bill/skill/scripts'))
import apibill  # noqa: E402

BASE = str(Path.home() / '.claude/projects/D--SideProjects-AI-fun').replace('\\', '/') + '/'
SESSIONS = [
    'f12e3f12-ff8c-4dab-a44e-d5483a37fd36', '8eb8ade6-adef-424f-b70d-f9d60dc48c38', '4c4d2f35-299b-4dee-90ab-ff6bea07e105',
    '106509a3-9114-4b41-8063-79c8c85f6740', '6f3d48bc-18f4-443d-a34b-63fe4d01fc0a', '40ce3bf8-4801-428b-81e7-fb076c92d553',
    '88f551dd-cb2e-45df-b4b3-ede4d0e2cbbb', 'd0b6382d-5621-4b7c-9096-36f68a0a6e18',
]
PAUSE = dt.timedelta(minutes=10)

files = []
for session in SESSIONS:
    files += [BASE + session + '.jsonl'] + glob.glob(BASE + session + '/**/*.jsonl', recursive=True)
apibill.glob.glob = lambda *a, **k: files

rows = sorted(apibill.read_rows(), key=lambda r: r['t'])
prices = apibill.load_prices()
models = {}
for r in rows:
    key, p = apibill.rates_for(r, prices)
    if not p:
        print('no price for', r['model'], '- its tokens are left out')
        continue
    cost = (r['in'] * p['input'] + r['out'] * p['output'] + r['rd'] * p['read'] + r['w5'] * p['write_5m'] + r['w1'] * p['write_1h']) / 1e6
    m = models.setdefault(key, [0, 0, 0])
    m[0] += cost
    m[1] += r['in'] + r['rd'] + r['w5'] + r['w1'] + r['out']
    m[2] += r['out']
gaps = [b['t'] - a['t'] for a, b in zip(rows, rows[1:])]
worked = sum((gap for gap in gaps if gap < PAUSE), dt.timedelta())
print('from', rows[0]['t'].astimezone(), 'to', rows[-1]['t'].astimezone())
print(f'worked {worked.total_seconds() / 3600:.2f} h (gaps under 10 min)')
for name, (cost, tokens, written) in [*models.items(), ('all', [sum(m[i] for m in models.values()) for i in range(3)])]:
    print(f'{name}: ${cost:.2f}, {tokens / 1e6:.1f}M tokens, {written / 1e6:.2f}M written')
print('prices', 'stale' if prices.get('stale') else 'live')

lines = {}
for name in subprocess.run(['git', 'ls-files', 'bear'], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split():
    if name.endswith(('.js', '.mjs', '.html')):
        part = 'tests' if '/tests/' in name else 'tools' if '/scripts/' in name else 'game'
        lines[part] = lines.get(part, 0) + len((ROOT / name).read_text(encoding='utf8').splitlines())
print('lines', lines, sum(lines.values()))
