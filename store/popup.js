import {findDownloadLinks} from './scanner.js';

const messages = {
  en: {
    title: 'Web Media Saver', language: 'العربية', switchLanguage: 'Switch to Arabic',
    scan: 'Scan this page again', files: 'Downloadable media', support: 'Help and source code on GitHub',
    scanning: 'Checking this page…', empty: 'This page doesn’t offer a direct audio or video download.',
    openPage: 'Open a web page to find downloadable files.', blocked: 'Chrome couldn’t read this page.',
    download: 'Download', downloadNamed: 'Download {name}',
    saved: 'Check the browser’s Downloads list.', failed: 'The browser couldn’t start the download.',
  },
  ar: {
    title: 'حفظ الوسائط', language: 'English', switchLanguage: 'التبديل للإنجليزي',
    scan: 'افحص الصفحة تاني', files: 'الملفات المتاحة للتنزيل', support: 'المساعدة والكود على GitHub',
    scanning: 'جارٍ فحص الصفحة…', empty: 'الصفحة دي مفيهاش رابط تنزيل مباشر لصوت أو فيديو.',
    openPage: 'افتح صفحة ويب عشان تلاقي الملفات المتاحة للتنزيل.', blocked: 'المتصفح مقدرش يقرأ الصفحة دي.',
    download: 'نزّل', downloadNamed: 'نزّل {name}',
    saved: 'هتلاقي التنزيل في قائمة تنزيلات المتصفح.', failed: 'المتصفح مقدرش يبدأ التنزيل.',
  },
};

const byId = id => document.getElementById(id);
const scan = byId('scan');
const list = byId('results');
const languageButton = byId('language');
let language = navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en';
let languageChanged = false;
let status;

function showStatus(key) {
  status = key;
  byId('scan-status').textContent = messages[language][key] || '';
}

function labelDownload(button) {
  button.textContent = messages[language].download;
  button.setAttribute('aria-label', messages[language].downloadNamed.replace('{name}', () => button.dataset.name));
}

function renderLanguage() {
  const copy = messages[language];
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  languageButton.lang = language === 'ar' ? 'en' : 'ar';
  languageButton.textContent = copy.language;
  languageButton.setAttribute('aria-label', copy.switchLanguage);
  scan.setAttribute('aria-label', copy.scan);
  scan.title = copy.scan;
  for (const element of document.querySelectorAll('[data-message]')) element.textContent = copy[element.dataset.message];
  for (const button of list.querySelectorAll('button')) labelDownload(button);
  showStatus(status);
}

function addFile(file) {
  const row = document.createElement('li');
  const format = document.createElement('span');
  format.className = 'source-format';
  format.textContent = file.extension.toUpperCase();

  const name = document.createElement('span');
  name.className = 'source-name';
  name.dir = 'auto';
  name.textContent = file.name;
  name.title = file.name;

  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.name = file.name;
  labelDownload(button);
  button.addEventListener('click', async () => {
    try {
      const options = {url: file.url, saveAs: true};
      if (file.filename) options.filename = file.filename;
      await chrome.downloads.download(options);
      showStatus('saved');
    } catch {
      showStatus('failed');
    }
  });
  row.append(format, name, button);
  list.append(row);
}

async function scanTab() {
  scan.disabled = true;
  list.replaceChildren();
  byId('site').textContent = '';
  showStatus('scanning');
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab?.url || !/^https?:\/\//i.test(tab.url)) {
      showStatus('openPage');
      return;
    }
    byId('site').textContent = new URL(tab.url).hostname;
    const [frame] = await chrome.scripting.executeScript({target: {tabId: tab.id}, func: findDownloadLinks});
    const files = frame?.result || [];
    for (const file of files) addFile(file);
    showStatus(files.length ? undefined : 'empty');
  } catch {
    showStatus('blocked');
  } finally {
    scan.disabled = false;
  }
}

languageButton.addEventListener('click', () => {
  languageChanged = true;
  language = language === 'ar' ? 'en' : 'ar';
  renderLanguage();
  chrome.storage.local.set({language}).catch(() => {});
});
scan.addEventListener('click', scanTab);
renderLanguage();
chrome.storage.local.get('language').then(({language: saved}) => {
  if (!languageChanged && saved !== language && ['en', 'ar'].includes(saved)) {
    language = saved;
    renderLanguage();
  }
}).catch(() => {});
scanTab();
