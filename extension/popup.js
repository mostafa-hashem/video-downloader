import {scanFrame, webUrl} from './media.js';
import {messages} from './messages.js';

const byId = id => document.getElementById(id);
const results = byId('results');
const scan = byId('scan');
const scanStatus = byId('scan-status');
const downloadPage = byId('download-page');
const downloadUrl = byId('download-url');
const quality = byId('quality');
const languageButton = byId('language');
let language = navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en';
let pageUrl;
let busy = false;
let tabRead = false;
let scanMessage;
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
  button.textContent = message('download');
  button.setAttribute('aria-label', message('downloadNamed', button.dataset.sourceName));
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
  for (const button of results.querySelectorAll('[data-source-name]')) localizeResultButton(button);
  renderSite();
  setScanMessage(scanMessage);
  renderStatus();
}

function refreshButtons() {
  downloadPage.disabled = !pageUrl || busy;
  downloadUrl.disabled = busy;
  quality.disabled = busy;
  for (const button of results.querySelectorAll('[data-stream]')) button.disabled = busy;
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
    label = {download: 'downloading', finalizing: 'finalizing'}[status.stage] || 'preparing';
  } else if (state === 'error') {
    label = ['setup', 'dependencies', 'connection', 'invalidUrl', 'busy'].includes(status.code)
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
  byId('setup').hidden = !(state === 'error' && ['setup', 'dependencies'].includes(status.code));
  byId('error-details').hidden = !status.detail;
  byId('error-text').textContent = status.detail || '';
}

async function startNative(url) {
  if (busy) return;
  if (!webUrl(url)) {
    showStatus({state: 'error', code: 'invalidUrl'});
    return;
  }
  showStatus({state: 'working'});
  try {
    const response = await chrome.runtime.sendMessage({action: 'download', url, quality: quality.value});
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
  localizeResultButton(button);
  if (stream) button.dataset.stream = '';
  button.addEventListener('click', () => stream ? startNative(url) : downloadFile(url));
  li.append(tag, name, button);
  results.append(li);
}

async function scanTab() {
  scan.disabled = true;
  results.replaceChildren();
  setScanMessage('scanning');
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    pageUrl = webUrl(tab?.url)?.href;
    tabRead = true;
    renderSite();
    refreshButtons();
    if (!pageUrl) {
      setScanMessage();
      return;
    }

    const frames = await chrome.scripting.executeScript({target: {tabId: tab.id, allFrames: true}, func: scanFrame})
      .catch(() => chrome.scripting.executeScript({target: {tabId: tab.id}, func: scanFrame}));
    const found = new Map();
    for (const frame of frames) {
      for (const source of frame.result || []) {
        if (!found.has(source.url)) found.set(source.url, source);
      }
    }
    for (const source of [...found.values()].slice(0, 20)) addResult(source);
    setScanMessage(found.size ? undefined : 'noResults');
  } catch {
    tabRead = true;
    renderSite();
    setScanMessage('scanBlocked');
  } finally {
    scan.disabled = false;
    refreshButtons();
  }
}

downloadPage.addEventListener('click', () => startNative(pageUrl));
byId('paste-form').addEventListener('submit', event => {
  event.preventDefault();
  startNative(byId('url').value.trim());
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
