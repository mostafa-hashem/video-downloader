export function webUrl(value) {
  if (typeof value !== 'string' || value.length > 16384) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

// Chrome serializes this function for injection, so it must be self-contained.
export function scanFrame() {
  const candidates = new Map();
  function add(value, mime = '', fromPlayer = false) {
    if (!value || value.length > 16384 || candidates.size >= 30) return;
    let url;
    try {
      url = new URL(value, document.baseURI);
    } catch {
      return;
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return;
    if (url.searchParams.has('bytestart') || url.searchParams.has('byteend')
      || /^\d+-\d*$/.test(url.searchParams.get('range') || '')) return;
    url.hash = '';
    if (candidates.has(url.href)) return;
    const extension = url.pathname.match(/\.([a-z\d]+)$/i)?.[1].toLowerCase();
    const mediaType = mime.split(';')[0].trim().toLowerCase();
    let format;
    if (extension === 'm3u8' || mediaType.includes('mpegurl')) format = 'HLS';
    else if (extension === 'mpd' || mediaType === 'application/dash+xml') format = 'DASH';
    else if (['mp4', 'webm', 'm4v', 'mov', 'ogv', 'mkv', 'avi', 'mpeg', 'mpg', '3gp'].includes(extension)) {
      format = extension.toUpperCase();
    } else if (fromPlayer && (mediaType.startsWith('video/') || !extension)) {
      format = mediaType.startsWith('video/') ? mediaType.slice(6).toUpperCase() : 'Video';
    }
    if (format) candidates.set(url.href, {url: url.href, format});
  }

  add(location.href, document.contentType, document.contentType.startsWith('video/'));
  for (const video of document.querySelectorAll('video')) {
    if (video.mediaKeys) continue;
    const sources = [...video.querySelectorAll('source[src]')];
    const currentSource = sources.find(source => source.src === video.currentSrc);
    add(video.currentSrc, currentSource?.type, true);
    add(video.getAttribute('src'), '', true);
    for (const source of sources) add(source.getAttribute('src'), source.type, true);
  }

  const metadata = document.querySelector(
    'meta[property="og:video:type"], meta[name="twitter:player:stream:content_type"]'
  )?.content;
  for (const meta of document.querySelectorAll(
    'meta[property="og:video"], meta[property="og:video:url"], meta[property="og:video:secure_url"], meta[name="twitter:player:stream"]'
  )) {
    add(meta.content, metadata);
  }
  for (const resource of performance.getEntriesByType('resource').slice(-350).reverse()) {
    add(resource.name);
  }
  for (const link of document.querySelectorAll('a[download][href]')) add(link.href);
  return [...candidates.values()];
}
