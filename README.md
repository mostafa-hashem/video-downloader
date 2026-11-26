# Web Video Downloader

إضافة بواجهة عربي وإنجليزي بتنزل فيديوهات من التبويب الحالي. غيّر اللغة من الزر أعلى الإضافة. اختيارك بيتحفظ. لو الصفحة فيها ملف مباشر زي MP4 أو WebM، هتلاقيه تحت **الفيديوهات المكتشفة** وتقدر تنزله من المتصفح. لو الفيديو على صفحة يوتيوب أو فيسبوك أو إنستجرام أو موقع تاني مدعوم، استخدم **نزّل فيديو الصفحة** أو الصق لينك الفيديو. التنزيل من الصفحة ومن بث HLS وDASH بيستخدم `yt-dlp` محليًا على الماك.

## تثبيت الإضافة

1. استخدم مجلد `extension` من المشروع أو فك ضغط `web-video-downloader.zip` في مكان ثابت.
2. افتح `chrome://extensions` في Chrome، أو `brave://extensions` في Brave، أو `edge://extensions` في Edge.
3. فعّل **Developer mode**. اضغط **Load unpacked** واختار مجلد `extension` اللي فيه `manifest.json`.
4. افتح صفحة فيديو واضغط أيقونة الإضافة. لو القائمة فاضية، شغّل الفيديو لحظات واضغط زر إعادة الفحص.

[دليل Chrome للتثبيت من مجلد](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)

## تفعيل التنزيل من روابط المواقع على macOS

شغّل الأوامر دي في Terminal من المجلد اللي فيه `extension` و`native`. هتحتاج Homebrew وPython 3.9 أو أحدث.

```sh
brew install yt-dlp ffmpeg
python3 native/install.py
```

مع Brave استخدم `python3 native/install.py --browser brave`، ومع Edge استخدم `python3 native/install.py --browser edge`. شغّل أمر التسجيل لكل متصفح هتستخدمه. ملفات التنزيل من الأداة المحلية بتتحفظ في `~/Downloads/Web Video Downloader`، وتقدر تقفل نافذة الإضافة والتنزيل يكمّل. افتحها تاني عشان تشوف التقدم أو تلغي التنزيل.

لو بتحدّث نسخة مثبّتة، شغّل `python3 native/install.py` من النسخة الجديدة واضغط **Reload** على كارت الإضافة في صفحة الإضافات. لو كنت فكّيت الضغط وثبّتّ من مجلد تاني، حدّث ملفات المجلد اللي المتصفح بيستخدمه قبل الـ **Reload**.

[تثبيت yt-dlp من Homebrew](https://formulae.brew.sh/formula/yt-dlp) · [طريقة ربط Chrome بالأداة المحلية](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)

## دعم المواقع

- افتح رابط الفيديو أو الريل نفسه. اختيار رقم للجودة بيحدد الحد الأقصى لما الموقع يعرّف دقة الفيديو. زرار المصادر المباشرة بينزل نفس الملف اللي ظهر في الصفحة.
- تنزيل يوتيوب وفيسبوك وإنستجرام بيعتمد على إتاحة الفيديو ودعم نسخة `yt-dlp` للموقع. الفيديوهات المحمية بـ DRM خارج نطاق الإضافة، وبعض الروابط اللي تتطلب تسجيل دخول أو بتواجه قيود من الموقع ممكن تفشل.
- الإضافة بتفحص التبويب عند الضغط عليها. أداة التنزيل بتتصل بالموقع من جهازك وبتستخدم الرابط اللي اخترته. الإضافة مفيهاش سيرفر وسيط ومش بتصدّر كوكيز أو بيانات تسجيل الدخول من المتصفح.

[مواقع yt-dlp المدعومة](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md)

## English setup

1. Open `chrome://extensions` in Chrome, `brave://extensions` in Brave, or `edge://extensions` in Edge. Turn on **Developer mode**, select **Load unpacked**, and choose the `extension` folder.
2. For page links and HLS or DASH streams on macOS, run `brew install yt-dlp ffmpeg` and then `python3 native/install.py` from the project folder. Add `--browser brave` or `--browser edge` when using those browsers.
3. Open the extension on a video page. Choose **Download this page’s video**, paste a link, or choose a detected file. Use the language button at the top to switch between English and Arabic. The Mac companion saves downloads to `~/Downloads/Web Video Downloader`.

When updating, run the installer again from the new version and click **Reload** on the extension card. If you installed from a separate extracted folder, update its files before reloading.
