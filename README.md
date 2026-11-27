# Web Video Downloader

This repository contains two browser extensions for saving media. Both provide a popup in English and Arabic.

| Edition | Distribution | Features |
| --- | --- | --- |
| Web Media Saver | [Chrome Web Store edition](docs/chrome-web-store.md) | Saves audio and video files that the current page explicitly offers as downloads. Installs without a companion app. |
| Web Video Downloader | [GitHub Releases](https://github.com/mostafa-hashem/video-downloader/releases/latest) | Detects direct files. Its macOS companion adds supported page and stream downloads, resolution selection, and audio export. |

## Web Video Downloader for GitHub

The full edition runs in Chrome, Brave, or Edge. It can save direct video files such as MP4 and WebM through the browser. On macOS, a local companion uses `yt-dlp` to download from supported pages and unprotected HLS and DASH streams.

The popup is available in English and Arabic. Use the language button at the top to switch languages. The extension remembers your choice.

## Install the extension

1. Download the full edition from [GitHub Releases](https://github.com/mostafa-hashem/video-downloader/releases/latest) and extract it to a folder you plan to keep. You can also clone this repository.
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

## Download video or audio

- Open a video or reel page and click the extension icon. Click **Show qualities for this page** or paste a link under **Use another link** and click **Show qualities**. Choose an available resolution, then click **Download**. If the site does not report a resolution, the popup offers the best available quality.
- Choose **Audio only** and click **Show audio options** to save the original audio track without re-encoding, or export an MP3 at 128, 192, or 320 kbps. The MP3 setting controls the output bitrate. The quality of the source track still applies.
- When the page exposes a direct file or stream, **Detected videos** appears. Use **Download** to save a direct file, or **Show qualities** to choose a resolution for an HLS or DASH stream.
- The macOS companion saves YouTube downloads as MP4 with H.264 video and AAC audio when audio is available. It preserves the selected resolution and re-encodes tracks only when needed for playback compatibility.
- The macOS companion saves files to `~/Downloads/Web Video Downloader`. Downloads continue when you close the popup. Reopen it to check progress or cancel.

## Update an existing installation

Replace the files in the folder Chrome, Brave, or Edge loaded, or pull the latest changes if you cloned the repository. On macOS, run the companion installer again from the updated project folder. Then click **Reload** on the extension card.

## Site support and privacy

Site support depends on the installed version of `yt-dlp` and the availability of the video. DRM-protected videos are unsupported, and some links may fail when a site requires sign-in or restricts access. [Supported sites in yt-dlp](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md)

The extension scans the active tab when you open it. The companion connects to the selected site directly from your Mac, with no intermediary server. Browser cookies and sign-in data stay in the browser.

## Build the packages

Run `python3 scripts/package_extensions.py` from the repository root. The two ZIP packages are written to `dist/`. The Chrome Web Store package has its own manifest and contains only the Web Media Saver extension. The full package includes the unpacked extension, documentation, and the macOS companion.
