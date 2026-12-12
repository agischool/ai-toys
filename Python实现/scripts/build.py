"""Build the ten experiments and reproducible downloads without npm dependencies."""
from pathlib import Path
import hashlib
import json
import shutil
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'source' / 'web'
PYTHON = ROOT / 'source' / 't1_python'
SERIES = ROOT / 'source' / 'series_python'
DOCS = ROOT / 'docs'
IGNORED_PARTS = {'__pycache__', '.venv', 'node_modules'}


def project_files():
    """Only release versioned sources. A standalone checkout ships the same inventory."""
    has_git = (ROOT.parent / '.git').exists() or (ROOT / '.git').exists()
    if has_git:
        raw = subprocess.check_output(
            ['git', 'ls-files', '-z', '--', 'source', 'scripts', 'tests'], cwd=ROOT)
        names = filter(None, raw.decode('utf-8').split('\0'))
    else:
        lines = (ROOT / 'MANIFEST.sha256').read_text(encoding='utf-8').splitlines()
        names = (line.split('  ', 1)[1] for line in lines)
    for name in sorted(names):
        rel = Path(name)
        if not rel.parts or rel.parts[0] not in ('source', 'scripts', 'tests'):
            continue
        if IGNORED_PARTS.intersection(rel.parts) or rel.suffix == '.pyc':
            continue
        path = ROOT / rel
        # Pages deliberately excludes dotfiles but includes the project manifest.
        if not has_git and rel.name == '.gitignore' and not path.exists():
            continue
        if '..' in rel.parts or path.resolve() != path or not path.is_file():
            raise ValueError(f'Expected a regular project file: {rel}')
        yield path


def checksums(root, files):
    return ''.join(f'{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.relative_to(root).as_posix()}\n'
                   for path in sorted(files, key=lambda p: p.as_posix()))


def write_download(filename, root, prefix, files):
    # Never collect local drafts, caches or reruns by walking the source directory.
    with zipfile.ZipFile(DOCS / filename, 'w') as archive:
        for path in files:
            name = prefix + '/' + path.relative_to(root).as_posix()
            info = zipfile.ZipInfo(name, date_time=(2026, 10, 1, 0, 0, 0))
            info.external_attr = 0o100644 << 16
            archive.writestr(info, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)


def main():
    files = list(project_files())
    sample = [p for p in files if PYTHON in p.parents]
    series = [p for p in files if SERIES in p.parents]
    series_manifest = SERIES / 'MANIFEST.sha256'
    required = {series_manifest, SERIES / 'requirements.lock', PYTHON / 'requirements.lock',
                PYTHON / 'fixtures.json', WEB / 'index.html', WEB / 'chapters.html'}
    missing = required.difference(files)
    if missing:
        raise ValueError(f'Incomplete source inventory: {sorted(missing)}')
    series_manifest.write_text(checksums(SERIES, (p for p in series if p != series_manifest)), encoding='utf-8')

    DOCS.mkdir(exist_ok=True)
    generated = []
    for path in files:
        if path.parent == WEB and path.suffix in {'.html', '.css', '.js', '.svg'}:
            shutil.copyfile(path, DOCS / path.name)
            generated.append(DOCS / path.name)
    fixtures = json.loads((PYTHON / 'fixtures.json').read_text(encoding='utf-8'))
    browser_fixtures = {key: fixtures[key] for key in ('version', 'seeds', 'counts', 'datasets')}
    (DOCS / 'fixture-data.js').write_text('export default ' + json.dumps(browser_fixtures, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
    (DOCS / '.nojekyll').write_text('', encoding='utf-8')
    write_download('t1-sample-python.zip', PYTHON, 't1_python', sample)
    write_download('ai-toys-python.zip', SERIES, 'ai_toy_series', series)
    files.extend(generated)
    files.extend(DOCS / name for name in ('fixture-data.js', '.nojekyll', 't1-sample-python.zip', 'ai-toys-python.zip'))
    files.extend(ROOT / name for name in ('README.md', 'package.json'))
    if (ROOT / '.gitignore').is_file():
        files.append(ROOT / '.gitignore')
    (ROOT / 'MANIFEST.sha256').write_text(checksums(ROOT, files), encoding='utf-8')
    print(f'Built docs/ with {len(sample)} sample and {len(series)} series files')


if __name__ == '__main__':
    main()
