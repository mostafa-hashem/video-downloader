from contextlib import contextmanager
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
AUDIO_OPTIONS = ('original', '128', '192', '320')
DEFAULT_AUDIO = '192'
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


def base_arguments(executable, ffmpeg):
    command = [
        executable, '--ignore-config', '--no-plugin-dirs', '--no-cache-dir',
        '--no-playlist', '--playlist-items', '1', '--socket-timeout', '30',
        '--ffmpeg-location', ffmpeg,
    ]
    for runtime in ('deno', 'node'):
        runtime_path = shutil.which(runtime)
        if runtime_path:
            command.extend(['--js-runtimes', f'{runtime}:{runtime_path}'])
            break
    return command


def dimension(value):
    return type(value) is int and 0 < value <= 99_999


def format_selector(quality, resolution):
    if resolution is not None:
        height, width = resolution.get('height'), resolution.get('width')
        if not dimension(height) or (width is not None and not dimension(width)):
            raise ValueError('Invalid video resolution.')
        filters = f'[height={height}]' + (f'[width={width}]' if width else '')
    elif quality in ('best', '1080', '720', '480'):
        filters = '' if quality == 'best' else f'[height<=?{quality}]'
    else:
        raise ValueError('Invalid video quality.')
    return f'bv{filters}+ba/b{filters}/bv{filters}'


def is_youtube_url(url):
    host = urlsplit(url).hostname.lower().rstrip('.')
    return any(host == domain or host.endswith(f'.{domain}')
               for domain in ('youtube.com', 'youtu.be', 'youtube-nocookie.com'))


def arguments(command, folder, url, selector):
    preferred = ['--format-sort', 'res,lang,codec:h264:aac'] if is_youtube_url(url) else []
    return [
        *command, '--format', selector, *preferred,
        '--newline', '--progress', '--progress-delta', '0.5', '--no-simulate', '--color', 'never',
        '--print', f'before_dl:{PARTS}%(requested_formats.:.{{format_id,filesize,filesize_approx}})j',
        '--progress-template', f'download:{PROGRESS}%(info.format_id)j\t%(progress.status)s\t%(progress._percent_str)s',
        '--print', f'after_move:{OUTPUT}%(filepath)j\t%(extractor_key)j',
        '--paths', str(folder), '--trim-filenames', '150',
        '--output', '%(title)s [%(id)s].%(ext)s',
        '--', url,
    ]


def available_resolutions(formats):
    by_height = {}
    for stream in formats:
        if stream.get('vcodec') == 'none' or stream.get('has_drm'):
            continue
        height, width = stream.get('height'), stream.get('width')
        if dimension(height):
            widths = by_height.setdefault(height, set())
            if dimension(width):
                widths.add(width)

    resolutions = [(height, width) for height, widths in by_height.items() for width in widths or {None}]
    resolutions.sort(key=lambda pair: (min(pair[0], pair[1] or pair[0]), pair[0], pair[1] or 0), reverse=True)
    return [{'height': height, 'width': width} for height, width in resolutions]


def inspect_video(command, url):
    try:
        result = subprocess.run([
            *command, '--simulate', '--quiet', '--format', f"{format_selector('best', None)}/ba",
            '--print', '%(title)j\t%(formats.:.{height,width,vcodec,acodec,has_drm})j\t%(.{height,width,vcodec,acodec,has_drm,ext})j',
            '--', url,
        ], capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=60)
    except subprocess.TimeoutExpired:
        send('error', code='qualityFailed', detail='Video information took too long to load.')
        return

    if result.returncode or not result.stdout.strip():
        detail = next((line.removeprefix('ERROR:').strip() for line in reversed(result.stderr.splitlines())
                       if line.startswith('ERROR:')), 'No video information was returned.')
        send('error', code='qualityFailed', detail=detail[:600])
        return

    title, metadata, direct_metadata = result.stdout.splitlines()[0].split('\t', 2)
    formats = json.loads(metadata) or [json.loads(direct_metadata)]
    has_audio = any(stream.get('acodec') != 'none' and not stream.get('has_drm') for stream in formats)
    audio_extensions = ('aac', 'alac', 'flac', 'm4a', 'mka', 'mp3', 'oga', 'opus', 'wav')
    has_video = any(stream.get('vcodec') != 'none' and not stream.get('has_drm')
                    and stream.get('ext') not in audio_extensions for stream in formats)
    send('qualities', title=json.loads(title)[:300], resolutions=available_resolutions(formats),
         hasVideo=has_video, audioOptions=AUDIO_OPTIONS if has_audio else ())


def stop_process(process, sig):
    try:
        os.killpg(process.pid, sig)
    except ProcessLookupError:
        pass


class DownloadCancelled(Exception):
    pass


class DownloadJob:
    def __init__(self):
        self.lock = threading.Lock()
        self.cancelled = False
        self.active = None
        threading.Thread(target=self.watch_browser, daemon=True).start()

    def watch_browser(self):
        try:
            message = read_message()
            if message is not None and message.get('action') != 'cancel':
                return
        except (AttributeError, OSError, ValueError):
            pass

        with self.lock:
            self.cancelled = True
            process = self.active
            if process is None:
                return
            stop_process(process, signal.SIGTERM)
        time.sleep(1)
        with self.lock:
            if self.active is process:
                stop_process(process, signal.SIGKILL)

    @contextmanager
    def run(self, command):
        with self.lock:
            if self.cancelled:
                raise DownloadCancelled
            process = self.active = subprocess.Popen(
                command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, encoding='utf-8', errors='replace',
                start_new_session=True, stdin=subprocess.DEVNULL,
            )
        try:
            with process:
                try:
                    yield process
                finally:
                    if process.poll() is None:
                        stop_process(process, signal.SIGKILL)
        finally:
            with self.lock:
                self.active = None
                cancelled = self.cancelled
        if cancelled:
            raise DownloadCancelled

    def run_checked(self, command, failure):
        with self.run(command) as process:
            output, _ = process.communicate()
        if process.returncode:
            detail = output.strip()[:450]
            raise ValueError(f'{failure} {detail}'.strip())
        return output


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


def fetch_video(job, command, folder):
    progress = DownloadProgress()
    source = None
    extractor = ''
    error = ''
    with job.run(command) as process:
        for line in process.stdout:
            line = line.rstrip('\r\n')
            if line.startswith(PARTS):
                progress.select(json.loads(line[len(PARTS):]))
            elif line.startswith(PROGRESS):
                format_id, status, percent = line[len(PROGRESS):].split('\t', 2)
                progress.update(json.loads(format_id), status, percent)
            elif line.startswith(OUTPUT):
                progress.finish()
                filename, key = line[len(OUTPUT):].split('\t', 1)
                source = Path(json.loads(filename)).resolve()
                extractor = json.loads(key)
            elif line.startswith('ERROR:'):
                error = line.removeprefix('ERROR:').strip()[:600]
        exit_code = process.wait()
    if exit_code or not source or not source.is_relative_to(folder) or not source.is_file():
        raise ValueError(error or 'No video file was produced.')
    return source, extractor


def compatible_mp4(job, source, folder, ffmpeg, ffprobe):
    info = json.loads(job.run_checked([
        ffprobe, '-v', 'error', '-show_entries', 'stream=codec_name,codec_type,pix_fmt:format=format_name',
        '-of', 'json', str(source),
    ], 'Could not inspect the downloaded video.'))
    video = next((track for track in info['streams'] if track.get('codec_type') == 'video'), None)
    if video is None:
        raise ValueError('The download contains no video track.')
    audio = next((track for track in info['streams'] if track.get('codec_type') == 'audio'), None)
    copy_video = video.get('codec_name') == 'h264' and video.get('pix_fmt') in ('yuv420p', 'yuvj420p')
    copy_audio = audio is None or audio.get('codec_name') == 'aac'
    container = info.get('format', {}).get('format_name', '').split(',')
    if source.suffix.lower() == '.mp4' and 'mp4' in container and copy_video and copy_audio:
        return source

    output_folder = folder / '.mp4'
    output_folder.mkdir()
    output = output_folder / source.with_suffix('.mp4').name
    video_options = ['-c:v', 'copy'] if copy_video else [
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p',
    ]
    audio_options = ['-c:a', 'copy'] if copy_audio else ['-c:a', 'aac', '-b:a', '192k']
    job.run_checked([
        ffmpeg, '-hide_banner', '-loglevel', 'error', '-i', str(source), '-map', '0:v:0', '-map', '0:a:0?',
        *video_options, *audio_options, '-movflags', '+faststart', str(output),
    ], 'Could not save the video as MP4.')
    return output


def export_audio(job, source, folder, ffmpeg, ffprobe, quality):
    if quality == 'original':
        codec = job.run_checked([
            ffprobe, '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name',
            '-of', 'default=noprint_wrappers=1:nokey=1', str(source),
        ], 'Could not inspect the audio track.').strip()
        if not codec:
            raise ValueError('The download contains no audio track.')
        extension = {'aac': 'm4a', 'alac': 'm4a', 'mp3': 'mp3', 'opus': 'opus',
                     'vorbis': 'ogg', 'flac': 'flac'}.get(codec, 'mka')
        encoding = ['-c:a', 'copy']
    else:
        extension = 'mp3'
        encoding = ['-c:a', 'libmp3lame', '-ar', '44100', '-b:a', f'{quality}k']

    output_folder = folder / '.audio'
    output_folder.mkdir()
    output = output_folder / source.with_suffix(f'.{extension}').name
    job.run_checked([
        ffmpeg, '-hide_banner', '-loglevel', 'error', '-i', str(source), '-map', '0:a:0',
        *encoding, str(output),
    ], 'Could not save the audio track.')
    return output


def download(command, url, selector, ffmpeg, ffprobe, audio=None):
    DESTINATION.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.partial-', dir=DESTINATION) as temporary:
        folder = Path(temporary).resolve()
        job = DownloadJob()
        source, extractor = fetch_video(job, arguments(command, folder, url, selector), folder)
        if audio:
            source = export_audio(job, source, folder, ffmpeg, ffprobe, audio)
        elif is_youtube_url(url) or extractor == 'Youtube':
            source = compatible_mp4(job, source, folder, ffmpeg, ffprobe)
        with job.lock:
            if job.cancelled:
                raise DownloadCancelled
            filename = save_output(source, DESTINATION)
        send('done', filename=filename)


def main():
    try:
        request = read_message()
        if request is None:
            return
        action, url = request.get('action'), request.get('url')
        if action not in ('inspect', 'download', 'downloadAudio') or not valid_url(url):
            raise ValueError('Invalid download request.')

        executable, ffmpeg = shutil.which('yt-dlp'), shutil.which('ffmpeg')
        ffprobe = shutil.which('ffprobe')
        if not executable or not ffmpeg or not ffprobe:
            send('error', code='dependencies', detail='yt-dlp, ffmpeg and ffprobe are required.')
            return

        command = base_arguments(executable, ffmpeg)
        if action == 'inspect':
            inspect_video(command, url)
        else:
            audio = request.get('audio', DEFAULT_AUDIO) if action == 'downloadAudio' else request.get('audio')
            if (action == 'downloadAudio' or audio is not None) and audio not in AUDIO_OPTIONS:
                raise ValueError('Invalid audio quality.')
            selector = 'ba/b' if audio else format_selector(request.get('quality'), request.get('resolution'))
            download(command, url, selector, ffmpeg, ffprobe, audio)
    except DownloadCancelled:
        send('cancelled')
    except BrokenPipeError:
        pass
    except (AttributeError, OSError, ValueError) as error:
        send('error', code='download', detail=str(error)[:600])


if __name__ == '__main__':
    main()
