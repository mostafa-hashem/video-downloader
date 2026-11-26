import {webUrl} from './media.js';

const HOST = 'com.mostafa.web_video_downloader';
const POPUP = chrome.runtime.getURL('popup.html');
let activePort;
let changes = Promise.resolve();

function saveStatus(status) {
  changes = changes.catch(() => {}).then(() => chrome.storage.session.set({status}));
  return changes;
}

function start(url, quality) {
  if (activePort) return {code: 'busy'};
  const parsed = webUrl(url);
  if (!parsed || !['best', '1080', '720', '480'].includes(quality)) {
    return {code: 'invalidUrl'};
  }

  const port = chrome.runtime.connectNative(HOST);
  activePort = port;
  const site = parsed.hostname;
  let finished = false;
  let progress;
  let stage;
  saveStatus({state: 'working', site});

  port.onMessage.addListener(message => {
    if (activePort !== port || finished) return;
    if (message.state === 'working') {
      // Older companions report a separate percentage for each stream.
      const previous = progress;
      const previousStage = stage;
      if (Number.isFinite(message.progress)) progress = Math.min(99, Math.max(progress ?? 0, message.progress));
      if (stage !== 'finalizing') stage = message.stage;
      if (progress !== previous || stage !== previousStage) {
        saveStatus({state: 'working', site, progress, stage});
      }
    } else if (['done', 'error', 'cancelled'].includes(message.state)) {
      finished = true;
      saveStatus({...message, site});
    }
  });

  port.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError?.message;
    if (activePort !== port) return;
    activePort = undefined;
    if (!finished) {
      const setup = /not found|not registered|forbidden|failed to start/i.test(error || '');
      saveStatus({state: 'error', site, code: setup ? 'setup' : 'connection', detail: error});
    }
  });

  try {
    port.postMessage({action: 'download', url: parsed.href, quality});
  } catch (error) {
    port.disconnect();
    activePort = undefined;
    saveStatus({state: 'error', site, code: 'connection'});
    throw error;
  }
  return {ok: true};
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.url !== POPUP) return;
  if (message.action === 'download') {
    try {
      respond(start(message.url, message.quality));
    } catch (error) {
      respond({code: 'connection', detail: error.message});
    }
  }
  if (message.action === 'cancel') {
    try {
      activePort?.postMessage({action: 'cancel'});
      respond({ok: Boolean(activePort)});
    } catch {
      respond({ok: false});
    }
  }
  if (message.action === 'status') {
    changes.catch(() => {}).then(async () => {
      const {status} = await chrome.storage.session.get('status');
      respond(status?.state === 'working' && !activePort
        ? {state: 'error', code: 'connection', site: status.site}
        : status);
    }).catch(() => respond(undefined));
    return true;
  }
});
