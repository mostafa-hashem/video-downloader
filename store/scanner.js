// Runs as a self-contained function in the current tab.
export function findDownloadLinks() {
  const extensions = new Set([
    'aac', 'avi', 'flac', 'm4a', 'm4v', 'mkv', 'mov', 'mp3', 'mp4', 'mpeg', 'mpg',
    'ogg', 'ogv', 'opus', 'wav', 'webm',
  ]);
  const found = new Map();

  for (const anchor of document.querySelectorAll('a[download][href]')) {
    if (found.size >= 30) break;
    let url;
    try {
      url = new URL(anchor.href);
    } catch {
      continue;
    }
    if (url.origin !== location.origin || !['http:', 'https:'].includes(url.protocol)
        || url.username || url.password || url.href.length > 16384) continue;

    url.hash = '';
    if (found.has(url.href)) continue;
    const suggested = anchor.getAttribute('download').trim();
    const urlName = url.pathname.split('/').pop();
    const extension = (suggested.match(/\.([a-z\d]+)$/i) || urlName.match(/\.([a-z\d]+)$/i))?.[1].toLowerCase();
    if (!extensions.has(extension)) continue;

    const filename = suggested.endsWith(`.${extension}`) && suggested.length <= 160 && !/[\\/<>:"|?*\x00-\x1f]/.test(suggested)
      && !suggested.startsWith('.') ? suggested : undefined;
    const label = filename || urlName;
    let name = label;
    try {
      if (!filename) name = decodeURIComponent(label);
    } catch {
      // Keep the URL spelling if it contains an invalid escape sequence.
    }
    found.set(url.href, {url: url.href, filename, name: name.slice(0, 160), extension});
  }

  return [...found.values()];
}
