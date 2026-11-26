# Web Video Downloader

Download videos from the current tab in Chrome, Brave, or Edge. The extension can save direct video files such as MP4 and WebM through the browser. On macOS, a local companion uses `yt-dlp` to download from supported pages, including YouTube, Facebook, and Instagram, and from unprotected HLS and DASH streams.

The popup is available in English and Arabic. Use the language button at the top to switch languages. The extension remembers your choice.

## Install the extension

1. Clone or download this repository, or extract `web-video-downloader.zip` to a folder you plan to keep.
2. Open `chrome://extensions` in Chrome, `brave://extensions` in Brave, or `edge://extensions` in Edge.
3. Turn on **Developer mode**, click **Load unpacked**, and select the `extension` folder containing `manifest.json`.

[Chrome's guide to loading an unpacked extension](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)

## Set up the macOS companion

Install Homebrew and Python 3.9 or later, then run these commands from the project folder containing `extension` and `native`.

```sh
brew install yt-dlp ffmpeg
python3 native/install.py
```

This registers the companion for Chrome. For Brave, run `python3 native/install.py --browser brave`. For Edge, run `python3 native/install.py --browser edge`. Run the installer once for each browser you use.

[yt-dlp on Homebrew](https://formulae.brew.sh/formula/yt-dlp) · [Chrome native messaging documentation](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)

## Download a video

- Open a video or reel page and click the extension icon. Choose a file under **Detected videos** to save it through the browser. If the list is empty, play the video for a few seconds and scan the page again.
- For page links, choose **Download this page’s video** or paste a link under **Use another link**. The quality selector sets a maximum resolution when the site reports the available resolutions. Direct downloads use the file the page provides.
- The macOS companion saves files to `~/Downloads/Web Video Downloader`. Downloads continue when you close the popup. Reopen it to check progress or cancel.

## Update an existing installation

Replace the files in the folder Chrome, Brave, or Edge loaded, or pull the latest changes if you cloned the repository. On macOS, run the companion installer again from the updated project folder. Then click **Reload** on the extension card.

## Site support and privacy

Site support depends on the installed version of `yt-dlp` and the availability of the video. DRM-protected videos are unsupported, and some links may fail when a site requires sign-in or restricts access. [Supported sites in yt-dlp](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md)

The extension scans the active tab when you open it. The companion connects to the selected site directly from your Mac, with no intermediary server. Browser cookies and sign-in data stay in the browser.
