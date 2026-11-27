# Web Media Saver

Web Media Saver lists audio and video files that the current page explicitly offers as downloads. Open the extension on a web page, then choose **Download** next to the file you want. The browser asks where to save it. Switch between English and Arabic using the button at the top.

The Chrome Web Store edition recognizes download links that point to the same website. It handles files such as MP4, WebM, MP3, and WAV. Streaming players, playlist manifests, and media on a different website are outside this edition's scope. It runs entirely in the browser and requires no companion app.

## Availability

The Chrome Web Store listing is pending publisher submission and review. [Chrome Web Store publishing process](https://developer.chrome.com/docs/webstore/publish)

## Support and source

Report a problem through GitHub Issues. Include the browser version and describe what you expected the extension to do. Avoid including private or signed download links. [Report an issue](https://github.com/mostafa-hashem/video-downloader/issues)

The extension scans the active tab when you open it, lets you save files through the browser, and stores your language choice locally. [Store edition source](https://github.com/mostafa-hashem/video-downloader/tree/main/store) · [Privacy policy](chrome-web-store-privacy.md)

## Developer testing

Build the packages with `python3 scripts/package_extensions.py`. Extract the Web Media Saver ZIP and select that folder through **Load unpacked** on `chrome://extensions`. Open a page served over HTTP or HTTPS containing a same-origin link such as `<a href="/sample.mp4" download>Download sample</a>`. The popup should show the link and offer to save it. On a page that only embeds a video player, the popup should report that the page offers no direct download.
