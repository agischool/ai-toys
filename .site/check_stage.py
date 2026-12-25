"""Check complete storyboards, reproducible HTML, resource paths and the stage size budget."""
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import subprocess
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
SERIAL = ROOT / '青少年AI科普连载'
HTML_LIMIT = 512 * 1024


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.resources = []
        self.links = []
        self.headings = []
        self.positions = []
        self.onward = {}
        self.progress = None
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in ('h1', 'h2', 'p') and 'data-beat' in attrs:
            point = int(attrs['data-beat'])
            self.positions.append(point)
            if tag != 'p':
                self.headings.append(point)
        if tag == 'img':
            assert attrs['alt'] and int(attrs['width']) > 0 and int(attrs['height']) > 0, attrs
        if attrs.get('id') == 'seek':
            self.progress = (attrs['type'], int(attrs['min']), int(attrs['max']))
        if tag == 'a' and attrs.get('href'):
            for name in set(attrs.get('class', '').split()) & {'read-next', 'onward'}:
                self.onward[name] = urlsplit(attrs['href'])
            self.links.append(attrs['href'])
        for key in ('src', 'href'):
            if attrs.get(key) and not (tag == 'a' and key == 'href'):
                self.resources.append(attrs[key])


def main():
    boards = sorted(SERIAL.glob('[0-9][0-9]_*/分镜.json'))
    if not boards:
        raise AssertionError('No storyboards found')
    # Compile in memory: testing must detect stale output, never silently repair it.
    script = """
const fs = require('node:fs'), crypto = require('node:crypto');
const { compileOne, readCatalog } = require('./.site/render_stage.cjs');
const catalog = readCatalog();
const folders = JSON.parse(fs.readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(folders.map(folder => {
  const { html, ...stats } = compileOne(folder, catalog);
  return { ...stats, hash: crypto.createHash('sha256').update(html).digest('hex') };
})));
"""
    results = json.loads(subprocess.check_output(
        ['node', '-e', script], input=json.dumps([p.parent.name for p in boards]).encode(), cwd=ROOT))
    questions = json.loads((ROOT / '.site/practice.json').read_text(encoding='utf-8'))
    assert set(questions) == {p.parent.name[:2] for p in boards}
    assert {q['lab'] for q in questions.values() if 'lab' in q} == set(range(1, 11))
    for i, (board, result) in enumerate(zip(boards, results, strict=True)):
        assert result['complete'], f'Incomplete storyboard: {board}'
        assert result['consumed'] == result['total'], f'Missing source units: {board}'
        output = board.with_name('互动版.html')
        raw = output.read_bytes()
        assert hashlib.sha256(raw).hexdigest() == result['hash'], f'Stale stage HTML: {output}; run npm run build'
        assert len(raw) <= HTML_LIMIT, f'Stage HTML exceeds 512 KiB: {output}'
        html = raw.decode('utf-8')
        page = Page(html)
        data = json.loads(html.split('<script type="application/json" id="stage-data">', 1)[1].split('</script>', 1)[0])
        number = board.parent.name[:2]
        assert data['number'] == number and all(questions[number][k] == v for k, v in data['practice'].items())
        if i < 16:
            observation, = (ROOT / '少年AI观察室').glob(number + '_*')
            assert f'../../少年AI观察室/{observation.name}/index.html#pictures' in map(unquote, page.links), board
        if lab := questions[number].get('lab'):
            filename = 'index' if lab == 1 else f't{lab}'
            assert f'../../Python实现/docs/{filename}.html' in page.links, board
        assert page.progress == ('range', 1, result['beats']), f'Progress range mismatch: {board}'
        assert page.positions == sorted(set(page.positions)) and page.positions[-1] < result['beats'], board
        assert page.headings == [s['first'] for s in data['sections']], f'Chapter mapping mismatch: {board}'
        for cls, mode in [('read-next', 'read'), ('onward', 'stage')]:
            dest = page.onward[cls]
            if i + 1 < len(boards):
                expected = boards[i + 1].with_name('互动版.html')
                assert (output.parent / unquote(dest.path)).resolve() == expected and dest.query == mode, board
            else:
                assert (output.parent / unquote(dest.path)).resolve() == ROOT / 'library.html' and dest.fragment == 'interactive', board
        source = board.with_name('正文.md').read_text(encoding='utf-8')
        for link in page.links:
            parsed = urlsplit(link)
            if parsed.scheme or parsed.netloc:
                assert parsed.scheme == 'https' and link in source, f'Unexpected external link: {link}'
        for value in page.resources + page.links:
            parsed = urlsplit(value)
            if parsed.scheme == 'data':
                continue
            if parsed.scheme or parsed.netloc:
                assert value in page.links, f'External runtime request: {value}'
                continue
            assert not parsed.path.startswith('/'), f'Path breaks Pages subdirectory: {value}'
            target = (output.parent / unquote(parsed.path)).resolve() if parsed.path else output
            assert target.is_relative_to(ROOT) and target.is_file(), f'Missing local resource: {value}'
        print(f"PASS: stage {board.parent.name[:2]}: {result['beats']} beats, "
              f"{result['total']}/{result['total']} source units, {len(raw) / 1024:.0f} KiB; links/resources OK")


if __name__ == '__main__':
    main()
