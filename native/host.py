import json
import os
from pathlib import Path
import re
import shutil
import signal
import struct
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import urlsplit


LENGTH = struct.Struct('=I')
PARTS = 'WVD_PARTS:'
PROGRESS = 'WVD_PROGRESS:'
OUTPUT = 'WVD_OUTPUT:'
PERCENT = re.compile(r'^\s*(\d+(?:\.\d+)?)%\s*$')
DESTINATION = Path.home() / 'Downloads' / 'Web Video Downloader'


class DownloadProgress:
    def __init__(self):
        self.weights = {}
        self.parts = {}
        self.last = -1
        self.finishing = False

    def select(self, formats):
        sizes = {entry['format_id']: entry.get('filesize') or entry.get('filesize_approx')
                 for entry in formats}
        self.weights = sizes if all(sizes.values()) else dict.fromkeys(sizes, 1)

    def update(self, format_id, status, percent):
        if self.finishing:
            return
        if status == 'finished':
            part = 100
        elif match := PERCENT.match(percent):
            part = min(float(match[1]), 99)
        else:
            return

        # Some downloaders fetch the selected video and audio together and report one percentage.
        if format_id in self.weights:
            self.parts[format_id] = max(self.parts.get(format_id, 0), part)
            total = sum(self.parts.get(key, 0) * weight for key, weight in self.weights.items())
            complete = all(self.parts.get(key) == 100 for key in self.weights)
            part = total / sum(self.weights.values())
        else:
            complete = status == 'finished'

        if complete:
            self.finish()
        elif (percent := min(int(part), 99)) > self.last:
            self.last = percent
            send('working', stage='download', progress=percent)

    def finish(self):
        if not self.finishing:
            self.finishing = True
            send('working', stage='finalizing', progress=99)


def read_exact(size):
    # The cancellation thread may still be waiting for input at process exit.
    data = bytearray()
    while len(data) < size:
        chunk = os.read(0, size - len(data))
        if not chunk:
            break
        data.extend(chunk)
    return data


def read_message():
    header = read_exact(LENGTH.size)
    if not header:
        return None
    if len(header) != LENGTH.size:
        raise ValueError('Invalid message header.')
    size, = LENGTH.unpack(header)
    if not 0 < size <= 96_000:
        raise ValueError('Invalid message length.')
    body = read_exact(size)
    if len(body) != size:
        raise ValueError('Incomplete message.')
    return json.loads(body)


def send(state, **fields):
    body = json.dumps({'state': state, **fields}).encode('utf-8')
    sys.stdout.buffer.write(LENGTH.pack(len(body)) + body)
    sys.stdout.buffer.flush()


def valid_url(value):
    if not isinstance(value, str) or not value or len(value) > 16_384:
        return False
    if any(ord(character) < 32 for character in value):
        return False
    parsed = urlsplit(value)
    return (parsed.scheme in ('https', 'http') and parsed.hostname
            and parsed.username is None and parsed.password is None)


def arguments(executable, ffmpeg, folder, url, quality):
    height = '' if quality == 'best' else f'[height<=?{quality}]'
    command = [
        executable, '--ignore-config', '--no-plugin-dirs', '--no-cache-dir',
        '--no-playlist', '--playlist-items', '1', '--socket-timeout', '30',
        '--ffmpeg-location', ffmpeg,
        '--format', f'bv{height}+ba/b{height}',
        '--newline', '--progress', '--progress-delta', '0.5', '--no-simulate', '--color', 'never',
        '--print', f'before_dl:{PARTS}%(requested_formats.:.{{format_id,filesize,filesize_approx}})j',
        '--progress-template', f'download:{PROGRESS}%(info.format_id)j\t%(progress.status)s\t%(progress._percent_str)s',
        '--print', f'after_move:{OUTPUT}%(filepath)j',
        '--paths', str(folder), '--trim-filenames', '150',
        '--output', '%(title)s [%(id)s].%(ext)s',
    ]
    for runtime in ('deno', 'node'):
        runtime_path = shutil.which(runtime)
        if runtime_path:
            command.extend(['--js-runtimes', f'{runtime}:{runtime_path}'])
            break
    return [*command, '--', url]


def stop_process(process, sig):
    try:
        os.killpg(process.pid, sig)
    except ProcessLookupError:
        pass


def watch_browser(process, cancelled):
    try:
        message = read_message()
        if message is not None and message.get('action') != 'cancel':
            return
    except (AttributeError, OSError, ValueError):
        pass
    cancelled.set()
    stop_process(process, signal.SIGTERM)
    time.sleep(1)
    stop_process(process, signal.SIGKILL)


def save_output(source, destination):
    target = destination / source.name
    counter = 2
    while True:
        try:
            os.link(source, target)
            return target.name
        except FileExistsError:
            target = destination / f'{source.stem} ({counter}){source.suffix}'
            counter += 1


def download(url, quality):
    executable = shutil.which('yt-dlp')
    ffmpeg = shutil.which('ffmpeg')
    if not executable or not ffmpeg or not shutil.which('ffprobe'):
        send('error', code='dependencies', detail='yt-dlp, ffmpeg and ffprobe are required.')
        return

    DESTINATION.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.partial-', dir=DESTINATION) as temporary:
        folder = Path(temporary).resolve()
        command = arguments(executable, ffmpeg, folder, url, quality)
        cancelled = threading.Event()
        with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              text=True, encoding='utf-8', errors='replace',
                              start_new_session=True, stdin=subprocess.DEVNULL) as process:
            threading.Thread(target=watch_browser, args=(process, cancelled), daemon=True).start()
            progress = DownloadProgress()
            source = None
            error = ''
            try:
                for line in process.stdout:
                    line = line.rstrip('\r\n')
                    if line.startswith(PARTS):
                        progress.select(json.loads(line[len(PARTS):]))
                    elif line.startswith(PROGRESS):
                        format_id, status, percent = line[len(PROGRESS):].split('\t', 2)
                        progress.update(json.loads(format_id), status, percent)
                    elif line.startswith(OUTPUT):
                        progress.finish()
                        source = Path(json.loads(line[len(OUTPUT):])).resolve()
                    elif line.startswith('ERROR:'):
                        error = line.removeprefix('ERROR:').strip()[:600]
                exit_code = process.wait()
            finally:
                if process.poll() is None:
                    stop_process(process, signal.SIGKILL)

        if cancelled.is_set():
            send('cancelled')
        elif exit_code or not source or not source.is_relative_to(folder) or not source.is_file():
            send('error', code='download', detail=error or 'No video file was produced.')
        else:
            filename = save_output(source, DESTINATION)
            send('done', filename=filename)


def main():
    try:
        request = read_message()
        if request is None:
            return
        url, quality = request.get('url'), request.get('quality')
        if request.get('action') != 'download' or not valid_url(url) or quality not in ('best', '1080', '720', '480'):
            raise ValueError('Invalid download request.')
        download(url, quality)
    except BrokenPipeError:
        pass
    except (AttributeError, OSError, ValueError) as error:
        send('error', code='download', detail=str(error)[:600])


if __name__ == '__main__':
    main()
