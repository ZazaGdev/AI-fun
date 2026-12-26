"""Hours, tokens and cost of Afterglow (#5476) from the session logs, per model. The same lead pane also worked on other tasks, and on its video (#5557)."""
import datetime as dt
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, 'D:/SideProjects/AI-fun/api-bill/skill/scripts')
import apibill

P = Path.home() / '.claude/projects/D--SideProjects-AI-fun'
SESSIONS = ['3260614c', 'a888947e', 'd7c294a9', 'f440a6ec', 'c8eb4a41', '2dfc9194', 'a15b5e6e']
END = dt.datetime.fromisoformat(sys.argv[1]) if len(sys.argv) > 1 else dt.datetime.now(dt.timezone.utc)
TOPICS = {
    'game': re.compile(r'afterglow|#?5476', re.I),
    'video': re.compile(r'#?5557|afterglow-video|Screen Recording', re.I),
    'other': re.compile(r'minefield|minesweeper|#?5483|tsunami|#?5473|meteor|#?5474|bear-page|#?5480', re.I),
}


def text_of(message):
    parts = message.get('content')
    if isinstance(parts, str):
        return parts
    return ' '.join(json.dumps(p.get('input')) if p.get('type') == 'tool_use' else p.get('text') or '' for p in parts or [] if isinstance(p, dict))


def topic_of(text, before):
    found = {name: len(words.findall(text)) for name, words in TOPICS.items()}
    if found['video']:
        return 'video'
    return before if found['game'] == found['other'] else max(('game', 'other'), key=found.get)


def helper_topic(path):
    for line in path.open(encoding='utf8', errors='ignore'):
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if d.get('type') == 'user' and d.get('agentId'):
            head = text_of(d.get('message') or {})
            game, other = TOPICS['game'].search(head), TOPICS['other'].search(head)
            topic = 'none' if not game and not other else 'game' if game and (not other or game.start() < other.start()) else 'other'
            return head[:110].replace('\n', ' '), topic
    return '', 'none'


prices = apibill.load_prices()
print('prices', prices['fetched'], 'stale', prices['stale'])
rows, times = {}, defaultdict(set)
topic = 'other'
for s in SESSIONS:
    main = next(P.glob(s + '*.jsonl'))
    for f in [main] + sorted((P / main.stem).rglob('agent-*.jsonl')):
        helper = f.name.startswith('agent-')
        if helper:
            head, part = helper_topic(f)
            print(f'  {s} {f.stem[:14]} {part:6} {head}')
        for line in f.open(encoding='utf8', errors='ignore'):
            try:
                d = json.loads(line)
            except ValueError:
                continue
            if not d.get('timestamp') or d.get('type') not in ('assistant', 'user'):
                continue
            t = dt.datetime.fromisoformat(d['timestamp'].replace('Z', '+00:00'))
            if t > END or (helper and d.get('agentId') and not f.stem.endswith(d['agentId'])):
                continue
            msg = d.get('message') or {}
            if not helper:
                if d['type'] == 'assistant':
                    topic = topic_of(text_of(msg), topic)
                part = topic
            times[part].add(t)
            u, model = msg.get('usage'), msg.get('model')
            if not u or not model or model == '<synthetic>':
                continue
            cc = u.get('cache_creation') or {}
            w5, w1 = cc.get('ephemeral_5m_input_tokens'), cc.get('ephemeral_1h_input_tokens')
            if w5 is None and w1 is None:
                w5, w1 = u.get('cache_creation_input_tokens') or 0, 0
            n = {'in': u.get('input_tokens') or 0, 'out': u.get('output_tokens') or 0, 'rd': u.get('cache_read_input_tokens') or 0, 'w5': w5 or 0, 'w1': w1 or 0}
            k = (msg.get('id'), d.get('requestId'))
            if k in rows:
                for x, v in n.items():
                    rows[k][x] = max(rows[k][x], v)
            else:
                rows[k] = {'part': part, 'model': model, 'fast': u.get('speed') == 'fast', 'helper': helper, **n}


def cost(r):
    key, p = apibill.rates_for(r, prices)
    if not p:
        sys.exit(f'no price for {key}')
    return (r['in'] * p['input'] + r['out'] * p['output'] + r['rd'] * p['read'] + r['w5'] * p['write_5m'] + r['w1'] * p['write_1h']) / 1e6


def hours(ts):
    ts = sorted(ts)
    return sum((b - a).total_seconds() for a, b in zip(ts, ts[1:]) if (b - a).total_seconds() <= 900) / 3600


def show(name, part):
    rs = [r for r in rows.values() if r['part'] == part]
    if not rs:
        return
    by = defaultdict(lambda: [0, 0, 0, 0.0])
    for r in rs:
        one = by[('helper ' if r['helper'] else 'lead ') + apibill.rates_for(r, prices)[0]]
        one[0] += 1
        one[1] += r['in'] + r['out'] + r['rd'] + r['w5'] + r['w1']
        one[2] += r['out']
        one[3] += cost(r)
    whole = [sum(one[i] for one in by.values()) for i in range(4)]
    print(f"{name}: {hours(times[part]):.1f} h, {whole[1] / 1e6:.1f}M tokens (written {whole[2] / 1e6:.2f}M), ${whole[3]:.2f}, from {min(times[part])} to {max(times[part])}")
    for who, one in sorted(by.items()):
        print(f'    {who}: {one[0]} replies, {one[1] / 1e6:.1f}M tokens (written {one[2] / 1e6:.2f}M), ${one[3]:.2f}')


show('GAME', 'game')
show('VIDEO', 'video')
show('(other work in the same sessions)', 'other')
print(dict(Counter(r['part'] for r in rows.values())))
