import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import shlex
import shutil
import sys
import tempfile


HOST = 'com.mostafa.web_video_downloader'
BROWSERS = {
    'chrome': 'Google/Chrome',
    'brave': 'BraveSoftware/Brave-Browser',
    'edge': 'Microsoft Edge',
}


def write_atomic(path, content, mode=0o644):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
        try:
            file.write(content)
            file.close()
            temporary.chmod(mode)
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description='Register the Web Video Downloader companion on macOS.')
    parser.add_argument('--browser', choices=BROWSERS, default='chrome')
    args = parser.parse_args()
    if sys.platform != 'darwin' or sys.version_info < (3, 9):
        parser.exit(1, 'This installer requires macOS and Python 3.9 or newer.\n')

    native_dir = Path(__file__).resolve().parent
    extension = json.loads((native_dir.parent / 'extension' / 'manifest.json').read_text(encoding='utf-8'))
    digest = hashlib.sha256(base64.b64decode(extension['key'])).hexdigest()[:32]
    extension_id = digest.translate(str.maketrans('0123456789abcdef', 'abcdefghijklmnop'))

    support = Path.home() / 'Library' / 'Application Support'
    installed = support / 'Web Video Downloader'
    launcher = installed / 'run-host'
    host_script = installed / 'host.py'
    write_atomic(host_script, (native_dir / 'host.py').read_text(encoding='utf-8'))
    path = os.pathsep.join(filter(None, [os.environ.get('PATH'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin']))
    write_atomic(launcher, (
        '#!/bin/sh\n'
        f'export PATH={shlex.quote(path)}\n'
        f'exec {shlex.quote(sys.executable)} -u {shlex.quote(str(host_script))}\n'
    ), mode=0o755)

    manifest = {
        'name': HOST,
        'description': 'Web Video Downloader local companion',
        'path': str(launcher),
        'type': 'stdio',
        'allowed_origins': [f'chrome-extension://{extension_id}/'],
    }
    manifest_file = support / BROWSERS[args.browser] / 'NativeMessagingHosts' / f'{HOST}.json'
    write_atomic(manifest_file, json.dumps(manifest, indent=2) + '\n')
    print(f'Registered for {args.browser}: {manifest_file}')
    print(f'Extension ID: {extension_id}')
    missing = [tool for tool in ('yt-dlp', 'ffmpeg', 'ffprobe') if not shutil.which(tool, path=path)]
    if missing:
        print(f'Missing tools: {", ".join(missing)}. Install them with: brew install yt-dlp ffmpeg')


if __name__ == '__main__':
    main()
