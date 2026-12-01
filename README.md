# UT Downloader

Search YouTube, listen before you download, and save videos as MP4 or MP3. A small Windows app
(유튜브 다운로더 by Daru), rewritten in Rust for version 2.

## What it does

- **Search** YouTube from the app, with search suggestions as you type. Twenty results at a time;
  scrolling to the end brings more.
- **Listen first**: ▶ on a result plays its sound in the bar at the bottom, with previous, next,
  seek, volume and autoplay.
- **Queue**: tick results and add them, double-click one, or paste a link. A playlist or channel
  link adds every video in it (up to 200); so does a link to a post on X (Twitter) or Instagram.
  Double-click a queued video to give its file another name.
- **Formats**
  - *Video*: MP4 with sound, at the quality you choose, from 240p to 2160p (4K), or the best there is.
  - *Audio*: MP3 at 192 kbps, encoded from the best sound stream YouTube has.
  - *Video only*: the picture without sound.
- **Files** are named after the video title, with an optional text in front of every name. Nothing
  is overwritten: a second `Song.mp3` becomes `Song (2).mp3`.
- **Four themes** (light, dark, *Theme 1*, *Theme 2*) and **four languages** (English, Japanese,
  Korean, Chinese). Without a choice the app follows Windows.

## Download

The [latest release](https://github.com/zeberity123/ut_downloader/releases/latest) has:

| File | What it is | Size |
|---|---|---|
| `UT-Downloader-<version>-win64-setup.exe` | the app; installs for the current user, no administrator rights, updates itself | about 4 MB |
| `UT-Downloader-<version>-win64-portable.exe` | the same app without an installer: run it from any folder | about 8 MB |
| `UT-Downloader-<version>-tools.7z` | ffmpeg and QuickJS, which the app fetches by itself on first start | about 30 MB |

Windows SmartScreen may warn because the program is not signed: **More info > Run anyway**.

**First start.** The app needs three open-source programs and downloads them once, about 54 MB,
into `%LOCALAPPDATA%\dev.zeberity123.ut-downloader\tools`:
[yt-dlp](https://github.com/yt-dlp/yt-dlp) (from its own release page, checked against that
release's checksums), [ffmpeg](https://www.gyan.dev/ffmpeg/builds/) and
[QuickJS-ng](https://github.com/quickjs-ng/quickjs) (from this repository's release, checked
against the `.sha256` next to the archive). Uninstalling the app removes them.

**Updates.** Two things keep themselves current:

- *yt-dlp*. YouTube changes often, and yt-dlp follows within days. The app looks for a newer
  yt-dlp every time it starts and replaces its copy without asking; the version in use is shown at
  the top right, and pressing it looks again. This is what keeps downloads working between
  versions of the app.
- *The app*. The installed app checks the release page when it starts and offers a newer
  version; **Install** downloads it, verifies its signature and runs the installer, which restarts
  the app. The portable exe cannot replace itself; it shows the notice with a link to the release
  page instead.

## How it is built

| Part | Where |
|---|---|
| Window, commands, preferences, updates | `src-tauri/src/lib.rs` (Rust, Tauri 2, the WebView2 that comes with Windows) |
| Search, links, previews: running yt-dlp | `src-tauri/src/ytdlp.rs` |
| The download queue, format choice, MP3 encoding | `src-tauri/src/download.rs` |
| Fetching the tools, updating yt-dlp | `src-tauri/src/tools.rs` |
| Interface | `web/` (plain HTML, CSS and JS; set in [Pretendard](https://github.com/orioncactus/pretendard), SIL OFL, `web/fonts/`) |
| Interactive parts of the interface | ported from [Lucian UX/UI Prompt](https://lucianlabs.dev/uxui-prompt/) (MIT), see `web/styles.css` |
| Release build | `packaging/build.ps1` |

The interface is the one from [UT Stems](https://github.com/zeberity123/ut_2_stems) and keeps its
rule: it is monochrome, and colour belongs to the content, here the thumbnails. The page never
touches the network or the disk itself; every search, preview and download is a command of the
Rust shell, which only accepts YouTube, X and Instagram links and video ids.

How the downloads are chosen (which player clients are asked, what happens after an HTTP 403, why
1440p and 4K are picked by resolution first) is carried over from the Python version and explained
where it happens, in `download.rs` and `ytdlp.rs`. `CHANGELOG.md` has the history behind each choice.

## Running from source

Requirements: Windows 10/11, [Rust](https://rustup.rs) with the MSVC build tools, Node.js, and
7-Zip for the tools archive (`winget install 7zip.7zip`).

```
git clone https://github.com/zeberity123/ut_downloader.git
cd ut_downloader
npm install
packaging\build.ps1 -Stage tools      (once: makes dist\UT-Downloader-<version>-tools.7z)
cd src-tauri
cargo build
cd ..
run.bat
```

A debug build takes ffmpeg and QuickJS from the archive in `dist\` instead of the release page.

## Tests

```
cargo test --lib             in src-tauri: file names, format strings, progress, link checks
npm run test:tauri           the window: first start, search, preview, queue, a download in each
                             format, cancelling, themes, languages, the yt-dlp update
```

`test:tauri` drives the WebView2 window through Playwright over the DevTools protocol, with an
empty profile under `diagnostics\`. It talks to the real YouTube and GitHub. Set
`UT_DOWNLOADER_TEST_APP` to a release `ut-downloader.exe` to test that instead of the debug build.
For the update-notice step the debug build has to accept a local update server:

```
set TAURI_CONFIG={"plugins":{"updater":{"dangerousInsecureTransportProtocol":true}}}
cargo build
```

## Making a release

1. Set the new version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.
2. `packaging\build.ps1 -Stage tauri` builds and signs the installer and writes `dist\latest.json`.
   The signing key is `%USERPROFILE%\.tauri\ut-downloader.key`; installed copies only accept
   updates signed with it, so keep a copy somewhere safe and never commit it.
3. Create the release `v<version>` and upload from `dist\`: the `-portable.exe`, the `-setup.exe`,
   its `.sig`, `latest.json` and the `.sha256` files.
4. The tools archive (`-tools.7z` and `-tools.7z.sha256`) belongs to the release named by
   `TOOLS_VERSION` in `src-tauri/src/tools.rs` (now `2.0.0`). Later releases do not need it again
   unless that constant moves, which makes every copy fetch the tools once more.

Version 1.4 of the Python app updates itself by taking the first `.exe` of the latest release.
Uploading the portable exe first should let those copies replace themselves with version 2; this
has not been tried against a real release yet.

## Donations

The header has a **Support** button that opens a Ko-fi page. It stays hidden until the link is
set: put it in `DONATE_URL` in `src-tauri/src/lib.rs` (for example `https://ko-fi.com/yourname`)
and release a new version.

## The Python version

`legacy/` holds version 1.4.13 (PyQt5) as it was: `app.py`, `downloader.py`, `theme.py`, `icons.py`,
the logo and its build scripts. It is kept for reference and is no longer built.

## Notes

- The tools archive carries ffmpeg from [gyan.dev](https://www.gyan.dev/ffmpeg/builds/) (GPL v3;
  its licence is in the archive as `ffmpeg-LICENSE.txt`) and QuickJS-ng (MIT).
- Only download what you have the right to keep.
