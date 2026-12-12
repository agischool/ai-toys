"""Exercise the build and Pages boundary without writing to the checkout."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import build
import package_pages as pages


class PackagingTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve() / 'source'
        self.destination = self.root.parent / 'public'
        for name in pages.REQUIRED_FILES:
            self.write(name)

    def write(self, name, text=''):
        path = self.root / name
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text(text, encoding='utf-8')
        return path

    def test_manifest_includes_wechat_page_without_storyboard(self):
        for name in ('.gitignore', 'package.json', 'Python实现/MANIFEST.sha256',
                     '青少年AI科普连载/README.md', '少年AI观察室/README.md',
                     '.site/.env', '.site/tests/__pycache__/cache.pyc', '.site/node_modules/test.js'):
            self.write(name)
        folder = '青少年AI科普连载/01_测试 文章/'
        self.write(folder + '正文.md', '# 标题')
        page = self.write(folder + '公众号_排版.html', '<h1>标题</h1>')
        with patch.object(build, 'ROOT', self.root), patch.object(build, 'PYTHON', self.root / 'Python实现'):
            build.write_manifest([])
        manifest = (self.root / 'MANIFEST.sha256').read_text(encoding='utf-8')
        digest = hashlib.sha256(page.read_bytes()).hexdigest()
        self.assertIn(f'{digest}  {folder}公众号_排版.html\n', manifest)
        self.assertNotRegex(manifest, r'\.env|__pycache__|node_modules')

    @unittest.skipUnless(shutil.which('git'), 'Pages staging requires Git')
    def test_tracked_sources_and_fresh_outputs_only(self):
        chapter = '青少年AI科普连载/01_测试 文章/'
        sources = [chapter + '正文.md', 'Python实现/source/web/app.js', 'Python实现/tests/README.md']
        outputs = [chapter + '公众号_排版.html', 'Python实现/docs/app.js',
                   '.site/readmes/Python实现/tests/README.html']
        private = [chapter + '草稿.md', 'Python实现/.env', '.site/readmes/notes.html']
        for name in sources + outputs + private:
            self.write(name)
        # A checkout hook can export GIT_DIR and GIT_INDEX_FILE. Isolate this fixture.
        env = {key: value for key, value in os.environ.items() if not key.startswith('GIT_')}
        self.enterContext(patch.dict(os.environ, env, clear=True))
        subprocess.run(['git', 'init', '-q'], cwd=self.root, check=True)
        subprocess.run(['git', 'add', '-f', '--', *sources], cwd=self.root, check=True)
        with patch.object(pages, 'ROOT', self.root), patch.object(sys, 'argv', ['package', str(self.destination)]):
            self.write('index.html', '<img src="新图.png">')
            with self.assertRaisesRegex(ValueError, '新图.png.*tracked'):
                pages.main()
            self.assertFalse(self.destination.exists())
            self.write('index.html', '<a href="Python实现/#%E7%9B%AE%E5%BD%95">实验</a>')
            self.write('Python实现/index.html', '<h1 id="目录">实验</h1>')
            pages.main()
        for name in sources + outputs + list(pages.REQUIRED_FILES):
            self.assertTrue((self.destination / name).is_file(), name)
        for name in private:
            self.assertFalse((self.destination / name).exists(), name)

    @unittest.skipIf(os.name == 'nt', 'Windows symlinks can require special privileges')
    def test_refuses_linked_source_directories(self):
        (self.root / 'Python实现/redirect').symlink_to(self.root.parent, target_is_directory=True)
        (self.root.parent / 'private.md').write_text('private', encoding='utf-8')
        with patch.object(pages, 'ROOT', self.root), \
                patch.object(pages, 'site_files', return_value={'Python实现/redirect/private.md'}):
            with self.assertRaisesRegex(ValueError, 'symlinks'):
                pages.stage_site(self.destination)
        self.assertFalse(self.destination.exists())

    def test_invalid_links_and_ambiguous_anchors(self):
        self.write('files/data.txt')
        for markup, error in (
            ('<meta http-equiv="refresh" content="0;url=missing.html">', 'Broken local resource'),
            ('<a href="files/">', 'Broken local resource'),
            ('<a href="files/DATA.txt">', 'Broken local resource'),
            ('<a href="files/data.txt/">', 'Broken local resource'),
            ('<a href="Python实现/#missing">', 'Broken HTML anchor'),
            ('<a href="%2Findex.html">', 'repository subpath'),
            ('<img src="%2E%2E/image.png">', 'escapes the site'),
            ('<div id="toc"></div><div id="toc"></div>', 'Duplicate HTML id'),
        ):
            with self.subTest(markup=markup), self.assertRaisesRegex(ValueError, error):
                self.write('index.html', markup)
                pages.validate_site(self.root)
