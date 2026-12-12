"""Build all three project entrypoints and collect the repository checksums."""
from pathlib import Path
import hashlib
import subprocess
import sys
import build_library

ROOT = Path(__file__).resolve().parents[1]
PYTHON = ROOT / 'Python实现'


def main():
    subprocess.run(["node", str(ROOT / ".site/render_articles.cjs")], check=True)
    subprocess.run(["node", str(ROOT / ".site/render_stage.cjs")], check=True)
    subprocess.run([sys.executable, str(PYTHON / 'scripts/build.py')], check=True)
    pages = build_library.build()
    subprocess.run(["node", str(ROOT / ".site/render_readmes.cjs")], check=True)
    write_manifest(pages)
    print(f'Built {len(pages)} pages for three parallel projects')


def write_manifest(pages):
    manifest = []
    for entry in (PYTHON / 'MANIFEST.sha256').read_text(encoding='utf-8').splitlines():
        digest, name = entry.split('  ', 1)
        manifest.append(('Python实现/' + name, digest))
    files = [*pages, PYTHON / 'MANIFEST.sha256', ROOT / 'README.md', ROOT / 'package.json',
             ROOT / '.gitignore', ROOT / '.nojekyll']
    site = ROOT / '.site'
    for path in site.rglob('*'):
        parts = path.relative_to(site).parts
        if any(p.startswith('.') or p in {'__pycache__', 'node_modules'} for p in parts):
            continue
        if path.is_file() and not path.is_symlink() and path.suffix not in {'.pyc', '.pyo'}:
            files.append(path)
    for slug, *_ in build_library.SERIES:
        files.append(ROOT / slug / 'README.md')
    serial = ROOT / '青少年AI科普连载'
    # WeChat pages are rendered independently of both the library and the storyboards.
    for source in serial.glob('[0-9][0-9]_*/正文.md'):
        files.append(source.with_name('公众号_排版.html'))
    for board in serial.glob('[0-9][0-9]_*/分镜.json'):
        files.extend([board, board.with_name('互动版.html')])
    for path in files:
        manifest.append((path.relative_to(ROOT).as_posix(), hashlib.sha256(path.read_bytes()).hexdigest()))
    (ROOT / 'MANIFEST.sha256').write_text(''.join(f'{digest}  {name}\n' for name, digest in sorted(manifest)), encoding='utf-8')


if __name__ == '__main__':
    main()
