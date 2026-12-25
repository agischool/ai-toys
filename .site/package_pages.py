"""Stage the published site, including hidden runtime assets, and reject broken links."""
import argparse
from html.parser import HTMLParser
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
PROJECTS = {'Python实现', '少年AI观察室', '青少年AI科普连载'}
ROOT_FILES = {'index.html', 'library.html', 'README.md', '.nojekyll'}
RUNTIME_FILES = {'.site/progress.js', '.site/library.css', '.site/library.js', '.site/assets/serial-robot.png',
                 '.site/stage/stage.css', '.site/stage/stage.js', '.site/assets/serial-robot-480.png'}
REQUIRED_FILES = ROOT_FILES | RUNTIME_FILES | {
    '.site/readmes/README.html', 'Python实现/docs/.nojekyll', 'Python实现/docs/fixture-data.js',
    'Python实现/docs/ai-toys-python.zip', 'Python实现/docs/t1-sample-python.zip',
} | {f'{name}/index.html' for name in PROJECTS} | {
    f'.site/readmes/{name}/README.html' for name in PROJECTS
}
ARTICLE_OUTPUTS = {'发布文案.md': 'index.html', '正文.md': '公众号_排版.html', '分镜.json': '互动版.html'}


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.path = path
        self.links = []
        self.ids = set()
        self.feed(path.read_text(encoding='utf-8'))
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'id' in attrs:
            if attrs['id'] in self.ids:
                raise ValueError(f'Duplicate HTML id: {self.path}: {attrs["id"]}')
            self.ids.add(attrs['id'])
        values = [attrs[key] for key in ('href', 'src') if attrs.get(key) is not None]
        if tag == 'meta' and (attrs.get('http-equiv') or '').lower() == 'refresh':
            _, _, redirect = (attrs.get('content') or '').partition(';')
            key, _, value = redirect.partition('=')
            if key.strip().lower() == 'url':
                values.append(value.strip().strip('"\''))
        for value in values:
            url = urlsplit(value)
            if not url.scheme and not url.netloc:
                self.links.append(value)


def validate_site(destination):
    destination = destination.resolve()
    # Check spelling even on case-insensitive local filesystems. Pages runs on Linux.
    files = {p for p in destination.rglob('*') if p.is_file()}
    for name in sorted(REQUIRED_FILES):
        if destination / name not in files:
            raise ValueError(f'Missing required site file: {name}. Run npm run build first.')
    # source/web holds build templates; their downloadable assets are assembled
    # in docs/. Validate the rendered pages, not those source templates.
    pages = {path: Page(path) for path in sorted(files) if path.suffix == '.html'
             and path.relative_to(destination).parts[:3] != ('Python实现', 'source', 'web')}
    links = 0
    for path, page in pages.items():
        for value in page.links:
            url = urlsplit(value)
            local_path = unquote(url.path)
            if local_path.startswith('/') or '\\' in local_path:
                raise ValueError(f'URL breaks the repository subpath: {path}: {value}')
            target = (path.parent / local_path).resolve() if local_path else path
            if not target.is_relative_to(destination):
                raise ValueError(f'URL escapes the site: {path}: {value}')
            if target.is_dir() or local_path.endswith('/'):
                target /= 'index.html'
            if target not in files:
                raise ValueError(f'Broken local resource: {path}: {value} → {target.relative_to(destination)}. '
                                 'Run npm run build and ensure new source assets are tracked by Git.')
            if url.fragment and target in pages and unquote(url.fragment) not in pages[target].ids:
                raise ValueError(f'Broken HTML anchor: {path}: {value}')
            links += 1
    if (destination / '.git').exists() or (destination / '.github').exists():
        raise ValueError('Git internals must not be published')
    print(f'Validated {len(pages)} HTML pages and {links} local resources/anchors')


def site_files():
    # Keep local drafts and account files out of Pages. Include known build
    # products even when a fresh build has created them for the first time.
    names = set(REQUIRED_FILES)
    tracked = subprocess.check_output(['git', 'ls-files', '--cached', '-z'], cwd=ROOT)
    for name in filter(None, tracked.decode('utf-8').split('\0')):
        rel = Path(name)
        if rel.parts[0] not in PROJECTS:
            continue
        if any(part.startswith('.') or part in {'__pycache__', 'node_modules'} for part in rel.parts):
            continue
        names.add(name)
        if rel.name == 'README.md':
            rendered = Path('.site/readmes') / rel.with_suffix('.html')
            if (ROOT / rendered).is_file():
                names.add(rendered.as_posix())
        if rel.parent == Path('Python实现/source/web') and rel.suffix in {'.html', '.css', '.js', '.svg'}:
            names.add(f'Python实现/docs/{rel.name}')
        if rel.name in ARTICLE_OUTPUTS and rel.parent.match('[0-9][0-9]_*'):
            names.add(rel.with_name(ARTICLE_OUTPUTS[rel.name]).as_posix())
    return names


def stage_site(destination):
    names = site_files()
    for name in sorted(names):
        source = ROOT / name
        if source.resolve() != source or not source.is_file():
            raise ValueError(f'Expected a regular site file: {name}. Run npm run build and check symlinks.')
        target = destination / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
    validate_site(destination)
    return len(names)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path, help='New staging folder outside this checkout')
    args = parser.parse_args()
    destination = args.destination.resolve()
    if destination.is_relative_to(ROOT) or destination.exists():
        parser.error('Use a new temporary directory outside this checkout')
    destination.parent.mkdir(parents=True, exist_ok=True)
    # A validation failure must not leave a partial site at the requested path.
    with tempfile.TemporaryDirectory(dir=destination.parent) as temp:
        staged = Path(temp) / 'site'
        count = stage_site(staged)
        staged.rename(destination)
    print(f'Staged {count} files at {destination}')


if __name__ == '__main__':
    main()
