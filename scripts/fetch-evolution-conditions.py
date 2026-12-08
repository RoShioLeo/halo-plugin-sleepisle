"""Refresh evolution requirement facts from Serebii's Sleep dex (manual, never during builds)."""
import concurrent.futures
import argparse
import hashlib
import json
import re
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / '.research' / 'evolution-conditions'
BASE = 'https://www.serebii.net'
CACHE.mkdir(parents=True, exist_ok=True)
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--refresh', action='store_true', help='Fetch fresh pages instead of using the research cache')
args = parser.parse_args()


class Node:
    def __init__(self, tag='', attrs=(), parent=None):
        self.tag, self.attrs, self.parent, self.children = tag, dict(attrs), parent, []

    def all(self, tag):
        return [x for child in self.children if isinstance(child, Node)
                for x in ([child] if child.tag == tag else []) + child.all(tag)]

    def text(self):
        return ' '.join(x.text() if isinstance(x, Node) else x for x in self.children)


class Tree(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.root = self.current = Node('root')
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        # Dex tables omit some closing tr/td tags; apply their HTML implied end tags.
        if tag in ('tr', 'td', 'th'):
            node = self.current
            while node.tag not in ('table', 'root'):
                if node.tag == tag or tag in ('td', 'th') and node.tag in ('td', 'th'):
                    self.current = node.parent
                    break
                node = node.parent
        node = Node(tag, attrs, self.current)
        self.current.children.append(node)
        if tag not in ('img', 'br', 'hr', 'meta', 'link', 'input', 'source', 'wbr'):
            self.current = node

    def handle_endtag(self, tag):
        node = self.current
        while node.tag != 'root':
            if node.tag == tag:
                self.current = node.parent
                break
            node = node.parent

    def handle_data(self, value):
        self.current.children.append(value)


def canonical(name):
    name = name.lower().replace('alolan', 'alola').replace('paldean', 'paldea').replace('hisuian', 'hisui').replace('jumbo', 'super')
    return ' '.join(sorted(x for x in re.findall(r'[a-z0-9]+', name)
                           if x not in ('form', 'forme', 'variety', 'size', 'average', 'medium')))


def fetch(path):
    file = CACHE / path.rsplit('/', 1)[-1]
    if args.refresh or not file.exists():
        request = urllib.request.Request(BASE + path, headers={'User-Agent': 'SleepIsle-data-research/0.2'})
        file.write_bytes(urllib.request.urlopen(request, timeout=25).read())
    return file.read_bytes()


index = Tree(fetch('/pokemonsleep/pokemon.shtml').decode('utf-8', 'replace')).root
urls = {canonical(a.text().strip()): a.attrs['href'] for a in index.all('a')
        if '/pokemonsleep/pokemon/' in a.attrs.get('href', '') and a.text().strip()}
catalog = json.loads((ROOT / 'web/data/catalog.json').read_text(encoding='utf-8'))
pokemon = {p['id']: p for p in catalog['pokemon'] if p['available']}
by_url = {urls[canonical(p['key'])]: p['id'] for p in pokemon.values() if canonical(p['key']) in urls}
targets_text = (ROOT / 'web/core/evolution-data.js').read_text(encoding='utf-8').split('export const EVOLUTION_TARGETS=')[1].split(';')[0]
targets = json.loads(targets_text)
paths = sorted({urls[canonical(pokemon[id]['key'])] for id in targets if id in pokemon and canonical(pokemon[id]['key']) in urls})


def requirements(text):
    text = re.sub(r'\s+', ' ', text).strip()
    candy = re.search(r'(\d+) [A-Za-z\s.\-\'’]+ Candy\b', text)
    skill = re.search(r'(?:Main )?Skill Level\s*(\d+)', text, re.I)
    level_text = re.sub(r'(?:Main )?Skill Level\s*\d+', '', text, flags=re.I)
    level = re.search(r'\bLevel\s*(\d+)', level_text)
    sleep = re.search(r'Sleep for\s*(\d+)\s*hours', text, re.I)
    items = re.findall(r'Use the\s+(.+?)(?= Use the| \d+ [A-Za-z\s.\-\'’]+ Candy| Sleep for| Evolve between| Level|$)', text)
    time = 'day' if re.search(r'6am to 6pm', text) else 'night' if re.search(r'6pm to 6am', text) else None
    gender = 'female' if 'Female Only' in text else 'male' if 'Male Only' in text else None
    return {k: v for k, v in {'level': int(level[1]) if level else None,
            'candy': int(candy[1]) if candy else None, 'items': items,
            'sleepHours': int(sleep[1]) if sleep else None, 'time': time, 'gender': gender,
            'skillLevel': int(skill[1]) if skill else None}.items() if v not in (None, [])}


def parse(path):
    body = fetch(path)
    tree = Tree(body.decode('utf-8', 'replace')).root
    table = next((t for t in tree.all('table') if t.attrs.get('class') == 'evochain'), None)
    if not table:
        return [], {'url': BASE + path, 'sha256': hashlib.sha256(body).hexdigest(), 'fetchedAt': datetime.fromtimestamp((CACHE / path.rsplit('/', 1)[-1]).stat().st_mtime, timezone.utc).isoformat(), 'rows': 0}
    rows = [x for x in table.children if isinstance(x, Node) and x.tag == 'tr']
    grid, occupied = [], {}
    for r, row in enumerate(rows):
        cells, c = {}, 0
        for cell in [x for x in row.children if isinstance(x, Node) and x.tag in ('td', 'th')]:
            while (r, c) in occupied:
                c += 1
            for rr in range(r, r + int(cell.attrs.get('rowspan', 1))):
                for cc in range(c, c + int(cell.attrs.get('colspan', 1))):
                    occupied[rr, cc] = cell
            c += int(cell.attrs.get('colspan', 1))
        grid.append({c: node for (rr, c), node in occupied.items() if rr == r})
    page_form = pokemon.get(by_url.get(path), {}).get('form')
    def species(cell):
        id = next((by_url[a.attrs['href']] for a in cell.all('a') if a.attrs.get('href') in by_url), None)
        if id and pokemon[id]['dex'] in (710, 711) and page_form:
            id = next((p['id'] for p in pokemon.values() if p['dex'] == pokemon[id]['dex'] and p['form'] == page_form), id)
        return id
    found = []
    for r, row in enumerate(grid):
        previous, between = None, []
        seen = set()
        for c, cell in sorted(row.items()):
            if id(cell) in seen:
                continue
            seen.add(id(cell))
            target = species(cell)
            if not target:
                between.append(cell.text())
                continue
            source, text = previous, ' '.join(between)
            if target not in targets.get(source, []) and r >= 2 and c in grid[r-1] and c in grid[r-2]:
                source, text = species(grid[r-2][c]), grid[r-1][c].text()
            if source and target in targets.get(source, []) and pokemon[target]['evolutionCount'] == pokemon[source]['evolutionCount'] + 1:
                rule = requirements(text)
                if 'candy' not in rule:
                    raise ValueError(f'Unparsed candy: {path} {source}>{target}: {text}')
                found.append({'from': source, 'to': target, **rule, 'source': BASE + path})
            previous, between = target, []
    return found, {'url': BASE + path, 'sha256': hashlib.sha256(body).hexdigest(), 'fetchedAt': datetime.fromtimestamp((CACHE / path.rsplit('/', 1)[-1]).stat().st_mtime, timezone.utc).isoformat(), 'rows': len(found)}


with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
    results = list(pool.map(parse, paths))
rules = {}
for entries, _ in results:
    for rule in entries:
        key = rule['from'] + '>' + rule['to']
        if key in rules:
            assert {k: v for k, v in rules[key].items() if k != 'source'} == {k: v for k, v in rule.items() if k != 'source'}, key
        rules[key] = rule
missing_edges = [a + '>' + b for a, children in targets.items() for b in children if a in pokemon and b in pokemon and pokemon[b]['evolutionCount'] == pokemon[a]['evolutionCount'] + 1 and a + '>' + b not in rules]
if missing_edges:
    raise ValueError('Missing requirements; existing generated files preserved: ' + ', '.join(missing_edges))
data = json.dumps(dict(sorted(rules.items())), ensure_ascii=False, indent=2)
(ROOT / 'web/core/evolution-conditions-data.js').write_text('// Requirement facts from the Sleep dex; provenance: docs/evolution-conditions-source.json.\nexport const EVOLUTION_CONDITIONS=' + data + ';\n', encoding='utf-8', newline='\n')
(ROOT / 'docs/evolution-conditions-source.json').write_text(json.dumps({'generatedAt': datetime.now(timezone.utc).isoformat(), 'retrievedAt': max(source['fetchedAt'] for _, source in results), 'publisher': 'Serebii.net community Sleep dex', 'rules': len(rules), 'sources': [source for _, source in results]}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
missing = [id for id in targets if id in pokemon and not any(rule['from'] == id for rule in rules.values())]
print(json.dumps({'rules': len(rules), 'pages': len(paths), 'missingSources': missing}, ensure_ascii=False))
