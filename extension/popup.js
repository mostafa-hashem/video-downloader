import {scanFrame, webUrl} from './media.js';
import {messages} from './messages.js';

const byId = id => document.getElementById(id);
const sources = byId('sources');
const results = byId('results');
const scan = byId('scan');
const scanStatus = byId('scan-status');
const downloadPage = byId('download-page');
const downloadUrl = byId('download-url');
const quality = byId('quality');
const downloadQuality = byId('download-quality');
const languageButton = byId('language');
const mediaControl = byId('media-mode');
let language = navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en';
let media = 'video';
let pageUrl;
let busy = false;
let tabRead = false;
let scanMessage;
let qualityLookup;
let currentStatus;
let statusRevision = 0;

function message(key, value) {
  return (messages[language][key] || '').replace('{value}', () => value ?? '');
}

function renderSite() {
  const site = byId('site');
  site.classList.toggle('host', Boolean(pageUrl));
  site.textContent = pageUrl ? new URL(pageUrl).hostname : message(tabRead ? 'openVideoPage' : 'readingTab');
}

function setScanMessage(key) {
  scanMessage = key;
  scanStatus.textContent = message(key);
}

function localizeResultButton(button) {
  const stream = Object.hasOwn(button.dataset, 'stream');
  const label = media === 'audio' ? 'showAudio' : stream ? 'showQualities' : 'download';
  button.textContent = message(label);
  button.setAttribute('aria-label', message(`${label}Named`, button.dataset.sourceName));
}

function renderMode() {
  const audio = media === 'audio';
  downloadPage.textContent = message(audio ? 'showAudioPage' : 'downloadPage');
  downloadUrl.textContent = message(audio ? 'showAudio' : 'showQualities');
  byId('quality-title').textContent = message(audio ? 'availableAudio' : 'availableQualities');
  quality.setAttribute('aria-label', message(audio ? 'audioQuality' : 'quality'));
  for (const button of results.querySelectorAll('[data-source-name]')) localizeResultButton(button);
  renderQualityPicker();
}

function renderLanguage() {
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  languageButton.lang = language === 'ar' ? 'en' : 'ar';
  for (const element of document.querySelectorAll('[data-message]')) {
    element.textContent = message(element.dataset.message, element.value);
  }
  for (const element of document.querySelectorAll('[data-label]')) {
    const label = message(element.dataset.label);
    element.setAttribute('aria-label', label);
    if (element.tagName === 'BUTTON') element.title = label;
  }
  renderSite();
  setScanMessage(scanMessage);
  renderMode();
  renderStatus();
}

function refreshButtons() {
  const blocked = busy || Boolean(qualityLookup && !qualityLookup.resolutions);
  mediaControl.disabled = busy;
  downloadPage.disabled = !pageUrl || blocked;
  downloadUrl.disabled = blocked;
  quality.disabled = busy || !qualityOptions()?.length;
  downloadQuality.disabled = quality.disabled || !quality.value;
  for (const button of results.querySelectorAll('[data-source-name]')) {
    button.disabled = blocked && (media === 'audio' || Object.hasOwn(button.dataset, 'stream'));
  }
}

function showStatus(status) {
  statusRevision += 1;
  currentStatus = status;
  renderStatus();
}

function renderStatus() {
  const status = currentStatus;
  const state = status?.state;
  busy = state === 'working';
  refreshButtons();
  byId('status').hidden = !state;
  if (!state) return;
  byId('status').dataset.state = state;
  byId('cancel').hidden = !busy;
  const progress = byId('progress');
  const value = state === 'done' ? 100 : status.progress;
  progress.hidden = !busy && state !== 'done';
  if (Number.isFinite(value)) progress.value = value;
  else progress.removeAttribute('value');

  let label = state;
  if (state === 'working') {
    const audio = status.media === 'audio';
    const phases = {download: 'downloading', finalizing: audio ? 'finalizingAudio' : 'finalizing'};
    label = phases[status.stage] || (audio ? 'preparingAudio' : 'preparing');
  } else if (state === 'error') {
    label = ['setup', 'dependencies', 'connection', 'invalidUrl', 'busy', 'updateRequired', 'qualityFailed'].includes(status.code)
      ? status.code : 'downloadFailed';
  }
  const percentage = busy && Number.isFinite(value)
    ? ` ${new Intl.NumberFormat(language, {style: 'percent', maximumFractionDigits: 0}).format(Math.floor(value) / 100)}`
    : '';
  const statusText = byId('status-text');
  const text = message(label) + percentage;
  if (statusText.textContent !== text) statusText.textContent = text;
  byId('filename').textContent = status.filename || '';
  byId('filename').hidden = !status.filename;
  byId('setup').hidden = !(state === 'error' && ['setup', 'dependencies', 'updateRequired'].includes(status.code));
  byId('error-details').hidden = !status.detail;
  byId('error-text').textContent = status.detail || '';
}

function qualityOptions() {
  return media === 'audio' ? qualityLookup?.audioOptions : qualityLookup?.resolutions;
}

function qualityLabel(option) {
  if (media === 'audio') return option === 'original' ? message('originalAudio') : `MP3 · ${option} kbps`;
  if (!option) return message('originalQuality');
  const {width, height} = option;
  if (!width) return `${height}p`;
  const dimensions = `${width} × ${height}`;
  return width >= height ? `${height}p · ${dimensions}` : dimensions;
}

function renderQualityPicker() {
  const lookup = qualityLookup;
  const resolved = Boolean(lookup?.resolutions);
  const options = qualityOptions() || [];
  const audio = media === 'audio';
  const feedback = byId('quality-feedback');
  byId('quality-picker').hidden = !lookup;
  byId('quality-source').textContent = lookup?.title || lookup?.url.hostname || '';
  feedback.hidden = !lookup || (resolved && options.length > 0);
  if (!feedback.hidden) {
    const empty = audio ? (lookup.audioOptions ? 'noAudio' : 'updateRequired') : 'noVideo';
    feedback.textContent = message(resolved ? empty : 'loadingQualities');
  }
  byId('quality-form').hidden = !options.length;
  byId('audio-quality-hint').hidden = !audio || !options.length;
  const selected = quality.value;
  quality.replaceChildren(new Option(message('chooseQuality'), ''));
  options.forEach((value, index) => {
    const option = new Option(qualityLabel(value), String(index));
    if (value && value !== 'original') option.dir = 'ltr';
    quality.append(option);
  });
  quality.value = selected || '';
  refreshButtons();
}

function clearQualityPicker() {
  qualityLookup = undefined;
  renderQualityPicker();
}

async function findQualities(value, source) {
  if (busy || (qualityLookup && !qualityLookup.resolutions)) return;
  const url = webUrl(value);
  if (!url) {
    showStatus({state: 'error', code: 'invalidUrl'});
    return;
  }
  const trigger = document.activeElement;
  const keyboardFocus = trigger?.matches(':focus-visible');
  const lookup = {url, source};
  qualityLookup = lookup;
  showStatus(undefined);
  renderQualityPicker();

  try {
    const reply = await chrome.runtime.sendNativeMessage('com.mostafa.web_video_downloader', {action: 'inspect', url: url.href});
    if (qualityLookup !== lookup) return;
    if (reply?.state !== 'qualities') {
      const code = reply?.detail === 'Invalid download request.' ? 'updateRequired' : reply?.code;
      clearQualityPicker();
      showStatus({state: 'error', code: code === 'download' ? 'qualityFailed' : code, detail: reply?.detail});
      return;
    }
    lookup.title = reply.title;
    lookup.resolutions = reply.hasVideo === false ? [] : reply.resolutions.length ? reply.resolutions : [null];
    lookup.audioOptions = reply.audioOptions;
    renderQualityPicker();
    if (qualityOptions()?.length && keyboardFocus
        && (document.activeElement === trigger || document.activeElement === document.body)) {
      quality.focus();
    } else if (media === 'audio' && !lookup.audioOptions) {
      showStatus({state: 'error', code: 'updateRequired'});
    }
  } catch (error) {
    if (qualityLookup !== lookup) return;
    clearQualityPicker();
    const code = /not found|not registered|forbidden|failed to start/i.test(error.message) ? 'setup' : 'qualityFailed';
    showStatus({state: 'error', code, detail: error.message});
  }
}

async function startNative() {
  if (busy || !quality.value) return;
  const selected = qualityOptions()?.[Number(quality.value)];
  if (selected === undefined) return;
  const request = media === 'audio'
    ? {action: 'downloadAudio', audio: selected}
    : {action: 'download', resolution: selected};
  showStatus({state: 'working', media});
  try {
    const response = await chrome.runtime.sendMessage({url: qualityLookup.url.href, ...request});
    if (!response?.ok) showStatus({state: 'error', code: response?.code, detail: response?.detail});
  } catch {
    showStatus({state: 'error', code: 'connection'});
  }
}

async function downloadFile(url) {
  try {
    await chrome.downloads.download({url, saveAs: true});
    setScanMessage('directStarted');
  } catch {
    setScanMessage('directFailed');
  }
}

function addResult({url, format}) {
  const parsed = webUrl(url);
  if (!parsed) return;
  const stream = ['HLS', 'DASH'].includes(format);
  const li = document.createElement('li');
  const tag = document.createElement('span');
  tag.className = 'source-format';
  if (format === 'Video') tag.dataset.message = 'video';
  tag.textContent = format === 'Video' ? message('video') : format;
  const name = document.createElement('span');
  name.className = 'source-name';
  name.dir = 'ltr';
  name.textContent = parsed.pathname.split('/').pop() || parsed.hostname;
  name.title = parsed.hostname + parsed.pathname;
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.sourceName = name.textContent;
  if (stream) button.dataset.stream = '';
  localizeResultButton(button);
  button.addEventListener('click', () => stream || media === 'audio' ? findQualities(url, 'source') : downloadFile(url));
  li.append(tag, name, button);
  results.append(li);
}

async function scanTab() {
  scan.disabled = true;
  sources.hidden = true;
  results.replaceChildren();
  setScanMessage();
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    pageUrl = webUrl(tab?.url)?.href;
    if (qualityLookup?.source === 'page' && qualityLookup.url.href !== pageUrl) clearQualityPicker();
    tabRead = true;
    renderSite();
    refreshButtons();
    if (!pageUrl) return;

    const frames = await chrome.scripting.executeScript({target: {tabId: tab.id, allFrames: true}, func: scanFrame})
      .catch(() => chrome.scripting.executeScript({target: {tabId: tab.id}, func: scanFrame}));
    const found = new Map();
    for (const frame of frames) {
      for (const source of frame.result || []) {
        if (!found.has(source.url)) found.set(source.url, source);
      }
    }
    for (const source of [...found.values()].slice(0, 20)) addResult(source);
  } catch {
    tabRead = true;
    renderSite();
  } finally {
    sources.hidden = results.childElementCount === 0;
    scan.disabled = false;
    refreshButtons();
  }
}

downloadPage.addEventListener('click', () => findQualities(pageUrl, 'page'));
mediaControl.addEventListener('change', event => {
  media = event.target.value;
  quality.value = '';
  renderMode();
});
byId('url').addEventListener('input', () => {
  if (qualityLookup?.source === 'pasted') clearQualityPicker();
});
byId('paste-form').addEventListener('submit', event => {
  event.preventDefault();
  findQualities(byId('url').value.trim(), 'pasted');
});
quality.addEventListener('change', refreshButtons);
byId('quality-form').addEventListener('submit', event => {
  event.preventDefault();
  startNative();
});
byId('cancel').addEventListener('click', async () => {
  try {
    await chrome.runtime.sendMessage({action: 'cancel'});
  } catch {
    showStatus({state: 'error', code: 'connection'});
  }
});

scan.addEventListener('click', scanTab);
let languageChanged = false;
languageButton.addEventListener('click', () => {
  languageChanged = true;
  language = language === 'ar' ? 'en' : 'ar';
  renderLanguage();
  chrome.storage.local.set({language}).catch(() => {});
});
renderLanguage();
chrome.storage.local.get('language').then(({language: savedLanguage}) => {
  if (!languageChanged && ['en', 'ar'].includes(savedLanguage) && language !== savedLanguage) {
    language = savedLanguage;
    renderLanguage();
  }
}).catch(() => {});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes.status) showStatus(changes.status.newValue);
});
const initialRevision = statusRevision;
chrome.runtime.sendMessage({action: 'status'}).then(status => {
  if (statusRevision === initialRevision) showStatus(status);
}).catch(() => {});
scanTab();
