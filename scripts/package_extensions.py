import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
SHARED = ('icon.png', 'icon-16.png', 'icon-32.png', 'popup.css')


def version(folder):
    return json.loads((ROOT / folder / 'manifest.json').read_text(encoding='utf-8'))['version']


def write_zip(filename, entries):
    output = DIST / filename
    with ZipFile(output, 'w', ZIP_DEFLATED) as archive:
        for path, name in sorted(entries):
            archive.write(path, name)
    print(output)


def main():
    DIST.mkdir(exist_ok=True)
    extension = ROOT / 'extension'
    assets = [file for file in extension.iterdir()
              if file.is_file() and file.suffix in ('.html', '.js', '.css', '.json', '.png')]
    full_files = (assets + list((ROOT / 'native').glob('*.py')) + [ROOT / 'README.md']
                  + list((ROOT / 'docs').glob('*.md')))
    write_zip(f'web-video-downloader-{version("extension")}.zip',
              [(file, file.relative_to(ROOT)) for file in full_files])

    store_files = [file for file in (ROOT / 'store').iterdir()
                   if file.is_file() and file.suffix in ('.html', '.js', '.css', '.json')]
    write_zip(f'web-media-saver-chrome-{version("store")}.zip',
              [(file, file.name) for file in store_files] + [(extension / name, name) for name in SHARED])


if __name__ == '__main__':
    main()
