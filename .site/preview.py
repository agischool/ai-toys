"""Serve a validated Pages snapshot on loopback without exposing the working tree."""
from pathlib import Path
import subprocess
import sys
import tempfile

from package_pages import stage_site


def main():
    with tempfile.TemporaryDirectory(prefix='ai-toys-preview-') as temp:
        public = Path(temp).resolve() / 'site'
        stage_site(public)
        print('预览地址 http://127.0.0.1:4174/library.html  ·  Ctrl+C 退出', flush=True)
        try:
            subprocess.run([sys.executable, '-m', 'http.server', '4174', '--bind', '127.0.0.1',
                            '--directory', str(public)], check=True)
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
