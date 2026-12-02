# Changelog

All notable changes to **ut_download (유튜브 다운로더 by Daru)** are recorded here.
This project follows a loose form of [Keep a Changelog][keep-a-changelog]; date
format is `YYYY-MM-DD`.

## v2.1.1 — 2026-12-02

### Added
- **Support button.** The ♥ Support button in the header opens the Ko-fi
  page, [ko-fi.com/daru39](https://ko-fi.com/daru39).

## v2.1.0 — 2026-12-01

### Added
- **Videos from X (Twitter).** A link to a post on x.com or twitter.com
  adds every video in the post to the queue, with its thumbnail; it
  downloads as MP4, MP3 or video only and can be previewed like a YouTube
  video.
- **Videos from Instagram.** Reels and posts (`/reel/…`, `/p/…`) work the
  same way, without signing in. The caption names the file instead of
  Instagram's "Video by …". Quality is measured on the short side, so
  1080p gives a 1080 × 1920 reel rather than 540 × 960; the highest
  quality Instagram offers is VP9.

## v2.0.0 — 2026-11-30

The app rewritten in Rust (Tauri 2), with the interface of
[UT Stems](https://github.com/zeberity123/ut_2_stems). Everything v1.4.13 did is
still there; the Python sources moved to `legacy/` for reference.

### Changed
- **Rust instead of Python.** The window is Tauri 2 on the WebView2 that
  comes with Windows; the installer is about 4 MB instead of a 46 MB
  PyInstaller exe. yt-dlp is no longer baked into the app: the official
  `yt-dlp_win.zip` is fetched on first start, together with ffmpeg and
  QuickJS, and run as a program.
- **yt-dlp updates itself.** v1.4.10 to v1.4.12 were all releases whose
  point was a newer yt-dlp or a reaction to one. The app now looks for a
  newer yt-dlp on every start, verifies it against the release's
  `SHA2-256SUMS` and swaps it in; the version in use is shown in the header.
- **A JavaScript runtime is included.** yt-dlp needs one for YouTube's
  player challenges; QuickJS-ng ships with the tools, so the full format
  ladder is available on a PC with no Deno or Node.
- **New interface**: three columns (queue, search and results, settings),
  four themes (light, dark, Theme 1, Theme 2) and four languages (English,
  Japanese, Korean, Chinese). 저장형식 is one three-way choice (Video,
  Audio, Video only) instead of two checkboxes. The log box is gone: each
  queue row shows what is happening to it, and a failed row keeps its reason.
- **Preview without converting.** The player plays Opus and AAC as they
  come, so the preview no longer waits for an MP3 transcode, and it asks
  for a small stream so a long mix starts sooner.
- **Search**: twenty results per page instead of ten plus five (one
  request to YouTube either way), and the suggestion list can be walked
  with the arrow keys.
- **Signed auto-update.** The installed app updates through Tauri's
  updater: the installer is verified against a signature before it runs.
  The swap-by-batch-file of v1.4.11 is gone.

### Added
- **Playlist and channel links**: pasting one adds every video in it (up
  to 200).
- **Cancel** for a running batch; the unfinished video goes back to the
  queue and no partial file is left.
- A finished queue stays on screen with what happened to each video;
  pressing Download again takes only what is new or failed.
- Live streams are marked and cannot be queued (they used to download
  without end).
- A **Support** button for a Ko-fi page, hidden until a link is set.
- Preferences are remembered: folder, format, quality, prefix, theme,
  language, volume, autoplay.

### Kept, on purpose
- The format strings, the player-client list, `-S proto`, and the 403
  retry that probes each fallback client before trusting it (v1.4.3 to
  v1.4.12) are ported unchanged; see `src-tauri/src/download.rs`.
- MP3 at 192 kbps with the 40 / 60 split of the progress bar between
  download and encoding; ` (2)` suffixes instead of overwriting; the
  warning when the picture is smaller than asked for.

### Notes
- v1.4 copies update themselves by downloading the first `.exe` asset of
  the latest release. With the portable exe uploaded first they should
  swap themselves for v2; this has not been tried against a real release.

## v1.4.13 — 2026-09-10

### Changed
- **The self-update now renames the exe to match the version it installs.**
  Release assets carry the version in their filename again as of v1.4.12
  (`ut_downloader_v1.4.12.exe`), and the updater swapped the new build in
  under the *old* name — leaving a file that advertised a version it no
  longer contained. The updater script now installs to the new version's
  filename, deletes the old file, and launches the renamed exe. Filenames
  without a version (`ut_download.exe`) are left alone, so anyone running
  a non-versioned build keeps the plain in-place swap.
- **A failed swap no longer strands the user.** If the install step fails
  (`move` returns non-zero — file locked, disk full, permissions), the
  script now relaunches the *old* exe instead of exiting silently with the
  app closed and nothing started.

### Notes
- The rename takes effect from this version onward: updating v1.4.12 →
  v1.4.13 still runs v1.4.12's updater, so the first renaming update is
  v1.4.13 → v1.4.14.
- If you keep a desktop shortcut or taskbar pin to a versioned exe, the
  rename will break it — the target filename changes. Pin the
  non-versioned build, or re-pin after an update.

## v1.4.12 — 2026-09-10

### Changed
- **Bundled yt-dlp updated to 2026.08.19** (from 2026.07.04).

### Fixed
- **The 360p fallback bug would have returned with the yt-dlp update.**
  v1.4.11 hard-coded `android_vr` as the first post-403 retry client
  because it was, at the time, the only client still serving the full
  DASH ladder. Under yt-dlp 2026.08.19 that flipped: `android_vr` is now
  360p-only and the new `visionos` client carries the ladder. A fixed
  ranking of player clients rots within weeks, so `_retry_after_403()`
  no longer trusts one. It probes what the pooled extraction can reach,
  then probes each candidate client and **skips any that can't match it**,
  falling back to raising the original 403 rather than handing back a
  silently downgraded file. Degraded clients can now sit in the candidate
  list harmlessly — they're only accepted when the video genuinely has
  nothing better.
- **1080p and below no longer download as fragmented HLS.** yt-dlp
  2026.08 began surfacing YouTube's HLS ladder (itags 603-614) next to
  the progressive DASH one, and its default sort ranks vcodec above
  protocol — so a VP9 m3u8 stream outranked the AVC1 https stream at the
  same resolution, turning a 583 MB single-connection 1080p download into
  an 885 MB fragmented one. `format_sort` now puts `proto` first,
  restoring https/DASH preference.

### Notes
- Release asset is now versioned again (`ut_downloader_v1.4.12.exe`) as
  in v1.4.9 and earlier. The in-app updater matches on the `.exe`
  extension, so it is unaffected.

## v1.4.11 — 2026-09-10

### Fixed
- **Every resolution came out 360p on some videos.** v1.4.10's HTTP 403
  fallback re-extracted with `android` first, and YouTube's SABR-only
  streaming experiment has since stripped that client's DASH URLs —
  it now serves nothing but itag 18 (360p combined). The retry
  therefore *succeeded* at 360p and silently discarded the 4K/1440p/
  1080p request, with no error shown. The 403 retry now runs over
  `_YT_RETRY_CLIENTS` (`android_vr`, `tv`, `web_safari`, `mweb`) —
  only clients that still publish the full resolution ladder.
- **Retry loop no longer masks the real failure.** The first error is
  kept and re-raised if every client fails, so a blocked fallback
  reporting `Requested format is not available` can't hide the
  original 403. A non-403 first failure still aborts immediately
  instead of burning through the whole client list.
- **Dead player clients removed from extraction.** `ios` needs a GVS
  PO token and returns storyboards only; `tv_embedded` no longer
  exists in yt-dlp and merely logged `unsupported client`. Both cost a
  wasted round-trip per download. `_YT_PLAYER_CLIENTS` is now
  `default, tv, mweb, web_embedded, android`, with the 360p-only
  `android` kept last as a Music-Premium / DRM-lock last resort.

### Added
- **In-app self-update.** `UpdateCheckWorker` now also reports the
  release's `.exe` asset URL and size, and the update `InfoBar` grows a
  `자동 업데이트` button (packaged exe only — a source checkout updates
  via git). New `UpdateDownloadWorker` streams the asset to
  `<exe>.new` next to the running exe with a progress bar and a
  size check, then a detached batch script waits for the process to
  exit (60 s cap), `move /y`s the new exe into place, relaunches it,
  and deletes itself — Windows can't overwrite a running exe in place.
- **Quality-downgrade warning.** If the delivered stream is below the
  requested resolution, the log now says so
  (`⚠ 요청한 2160p 대신 360p로 받았습니다`) instead of leaving an
  unexplained small file.

## v1.4.10 — 2026-07-27

### Added
- **403 retry via fallback player clients.** YouTube sometimes 403s one
  player client's media URLs (URL expiry, unsolved JS challenge,
  datacenter flagging) while another client's still work. Since the URLs
  come from extraction, a plain retry can't help — `_ydl_download` now
  re-extracts with a single specific client to mint fresh URLs. (The
  client list chosen here regressed quality; see v1.4.11.)

## v1.4.9 — 2026-07-27

### Added
- **1440p and 2160p (4K) resolution options.** YouTube publishes
  anything above 1080p as VP9/AV1 in WebM only — H.264/mp4 stops at
  1080p — so the old mp4-first format preference silently capped
  `최고 화질` at 1080p. New `_resolution_first()` makes any target above
  1080p (including `최고 화질`) select by resolution regardless of
  container, and the result is remuxed into `.mp4` by the bundled
  ffmpeg (stream copy, no re-encode).

## v1.4.8 — 2026-04-29

### Added
- **Startup update check.** The app now hits
  `https://api.github.com/repos/zeberity123/ut_downloader/releases/latest`
  ~2.5 s after launch (deferred so the cold-start isn't blocked) and,
  if the latest tag's numeric version is greater than the embedded
  `__version__`, shows a sticky Fluent `InfoBar` in the top-right with
  a `GitHub에서 받기` button that opens the release page in the user's
  browser. New `UpdateCheckWorker` lives in `downloader.py`. The check
  is intentionally silent on failure — no toast on offline, rate-limit,
  or any other error path; we don't want a transient connectivity blip
  to nag the user. No actual self-replacement (Windows can't reliably
  swap a running exe), just notify and link out.

## v1.4.7 — 2026-04-29

### Changed
- **MP3 progress slot rebalanced 40 % download / 60 % encode** (was
  90 / 10). For long audio the libmp3lame transcode dominates the
  wall-clock time — user reported ~30 s download vs. ~80 s encode for
  a 2-hour album — so the bar's visual rate now better matches actual
  time consumed. Video+audio merge stays at 90 / 10 since yt-dlp's
  inline ffmpeg merge is fast (stream copy, no re-encode); video-only
  stays at 100 / 0 since there's no post-processing.

## v1.4.6 — 2026-04-29

### Changed
- **Progress bar advances during the MP3 encode phase too.** v1.4.4
  reserved the 90–100 % slice for "post-processing" but didn't actually
  watch ffmpeg, so on long audio (e.g. a 2-hour album where the encode
  takes ~80 s on its own) the bar sat frozen at 90 % for the entire
  transcode. New `_ffmpeg_with_progress` helper invokes ffmpeg with
  `-progress pipe:1 -nostats`, parses the `out_time_us=` lines as they
  stream in, and maps elapsed-encode-seconds onto the 90→100 % slice
  using `item['length']` as the denominator. ffmpeg writes a progress
  block roughly every half-second, so the bar advances smoothly through
  the entire transcode.

## v1.4.5 — 2026-04-29

### Changed
- **Audio downloads now prefer the highest available bitrate.**
  `AUDIO_FORMAT` flipped from `140 / bestaudio[ext=m4a] / bestaudio /
  best` to `bestaudio / 140 / best`. For most YouTube videos this picks
  itag 251 (Opus webm at 128–160 kbps) instead of itag 140 (AAC m4a at
  128 kbps). Same bitrate, more efficient codec — Opus 128 kbps is
  noticeably cleaner than AAC 128 kbps, and on videos where YouTube
  serves Opus at 160 kbps the gap is wider. ffmpeg's MP3 transcode
  handles webm/Opus input the same way it handles m4a/AAC, so the
  output `.mp3` chain is unchanged. Music-Premium-locked tracks still
  fall through to combined mp4 (itag 18) → MP3 via the `/best` tail.
- Renamed the internal `m4a_path` variable to `audio_path` since the
  source container is no longer guaranteed to be m4a.

## v1.4.4 — 2026-04-29

### Changed
- **Progress bar tracks the whole pipeline, not just the download.**
  Previously the bar filled to 100 % the moment yt-dlp finished writing
  the .m4a — the MP3 transcode (which can take a minute on long audio
  like a 2-hour album) ran with the bar already full. Now the
  `DownloadWorker.progress` signal carries `(items_completed,
  pct_in_current_item)`; each item gets a 100-unit slot on the bar:
  - **MP3 download**: yt-dlp covers 0–90 %, ffmpeg transcode fills 90–100 %.
  - **Video + audio (merged)**: yt-dlp's download + inline merge covers
    0–90 %, the rename pass fills 90–100 %.
  - **Video only**: yt-dlp covers the full 0–100 %.
  Bar range is now `total_items * 100`.
- **`0/N` counter only advances when an item is fully finished**
  (download + transcode + rename), not when an item starts. Matches the
  user expectation that the count reflects "how many are done" rather
  than "how many have been picked up." Failed items still advance the
  counter — failure is also a terminal state.

## v1.4.3 — 2026-04-29

### Fixed
- **Video+audio downloads were silent** — the merged-format string
  `{v_filter}+{AUDIO_FORMAT}/best[ext=mp4]/best` parsed wrong:
  yt-dlp binds `+` tighter than `/`, so for `Highest` it expanded to
  alternates `bestvideo[ext=mp4]` / `bestvideo+140` / `bestaudio[ext=m4a]`
  / `bestaudio` / `best[ext=mp4]` / `best`. Alternative #1 is video-only
  and won the alternation, producing `.mp4` files with no audio track.
  Replaced with `_merged_format(target)` that lists each alternate as a
  complete `video+audio` (or combined-best) spec — never `bestvideo`
  alone.
- **MP3 download failed on Music-Premium-locked tracks** with
  `Requested format is not available` (e.g.
  `https://youtu.be/LXkET__T_2M`). `AUDIO_FORMAT` now ends with `/best`
  so yt-dlp falls through to the combined mp4 (e.g. itag 18) when no
  audio-only stream is published; ffmpeg's `-vn` then strips the video
  track during MP3 transcode. Quality drops to whatever AAC the combined
  format ships with (typically ~96 kbps), but the download succeeds.

## v1.4.2 — 2026-04-28

### Fixed
- **`URL 추가` failed with `This video is not available`** for some
  videos that worked under the v1.3 pytubefix backend (e.g.
  `https://youtu.be/LXkET__T_2M`). The v1.4 yt-dlp swap dropped the
  multi-client cycle the pytubefix code had — yt-dlp's default `web`
  client is blocked on Music-Premium-locked, age-gated, and DRM tracks.
  Restored the fallback chain via `extractor_args.youtube.player_client
  = ['default', 'android', 'ios', 'tv_embedded', 'web_embedded',
  'mweb']`. yt-dlp tries clients in order and short-circuits on the
  first success, so normal URLs and search are unaffected.
- **Audio format fallback**: `AUDIO_FORMAT` now resolves to
  `140 / bestaudio[ext=m4a] / bestaudio` so MP3 downloads still
  succeed when itag 140 isn't published to non-auth clients.
- **Video-only fallback**: when no DASH video stream is available
  (locked content), fall through to combined `best[ext=mp4] / best`
  formats instead of failing outright.

## v1.4.1 — 2026-04-28

### Fixed
- **Onefile exe crashed on bare PCs** with
  `ModuleNotFoundError: No module named 'PyQt5.QtSvg'` at app launch.
  Both `qfluentwidgets.common.icon` and
  `qframelesswindow.titlebar.title_bar_buttons` import `QtSvg` at top
  level, so it must be in the bundle. Dropped the
  `--exclude-module PyQt5.QtSvg` line from `build.bat`. v1.3 had the
  same latent bug; the dev PC happened to mask it.

## v1.4 — 2026-04-28

A search-speed pass. Cold search now returns in ~1.2 s instead of 3–8 s
on Korean queries; repeat searches are instant. The backend swap also
ends the cat-and-mouse with YouTube's bot detection that prompted the
v1.3 client-fallback code.

### Added
- **In-memory result cache** keyed by lowercased query. LRU-trimmed at
  32 entries. Repeat searches restore the full scrolled-through list
  (initial 10 + every "load more" batch the user pulled this session)
  without hitting the network. Log shows `(캐시됨)` on a hit.
- **Streaming search results** — rows now appear as they parse instead of
  all-at-once after the full list resolves. Sentinel placement deferred
  to end-of-stream so it stays at the bottom.

### Changed
- **Backend: yt-dlp** (was `pytubefix`).
  - Search uses yt-dlp's flat extractor (`extract_flat='in_playlist'`),
    which returns just IDs / titles / durations / channels in a single
    InnerTube round-trip — no per-video page fetches.
  - Single-URL info via `extract_info(url, download=False)`.
  - Downloads go through `yt_dlp.YoutubeDL` with format selectors
    mapped from the resolution combo (`bestvideo[ext=mp4][height<=N]`
    + itag 140 audio); video+audio merging handled inline by yt-dlp
    when ffmpeg is supplied.
  - `_make_yt` / `_make_search` clients fallback retired — yt-dlp's own
    extractor handles bot evasion + format selection robustly.
- **`_make_search` returns `(search_obj, videos)`** instead of just the
  search object. `SearchWorker` no longer triggers a redundant
  `list(s.videos)` round-trip after verification.
- **`SearchWorker` signal contract**: `cache_hit / started_search /
  one_result / finished_loading / error` — replaces the all-at-once
  `finished_results(list, search_obj)`.

### Build
- `requirements.txt`: `yt-dlp>=2025.1.0` (was `pytubefix>=10.4.0`).
- `build.bat`: `--collect-all yt_dlp` (was `--collect-submodules pytubefix`).
- ffmpeg.exe still bundled inside the onefile build.

## v1.3 — 2026-04-28

### Added
- **Multi-client fallback** for both video info fetch and search.
  YouTube's bot-detection scores requests using the query string and
  the InnerTube client; some Korean queries (e.g. `인기동요 모음`)
  triggered the WEB client's bot heuristic in v1.2 and silently
  returned zero results. v1.3 cycles through `WEB → WEB_EMBED →
  ANDROID_VR → IOS → TV_EMBED` automatically — both on bot-detection
  exceptions and on empty-result responses — until one client passes.
  - `_make_yt(url, on_progress_callback=...)` for `YouTube(...)` calls.
  - `_make_search(query, max_results=N)` for `Search(...)` calls.

### Changed
- **pytubefix `>=10.4.0`** required (was `>=8.0.0`).
- All five `YouTube(...)` / `Search(...)` call-sites in
  `downloader.py` (`SearchWorker`, `LoadMoreWorker`,
  `FetchInfoWorker`, `DownloadWorker`, `AudioDownloadWorker`) routed
  through the helpers.

### Build
- ffmpeg.exe still bundled inside the onefile build.

## v1.2 — 2026-04-28

### Added
- **`폴더열기` button** next to `다운로드 시작` — opens the configured
  destination folder in Windows Explorer (`os.startfile`) without
  leaving the app. Falls back to a warning toast if the path doesn't
  exist.
- New custom-painted **folder icon** (`icons._render_folder_icon`),
  rendered in the same outlined-polyline style as the existing
  download / player glyphs.

### Changed
- `다운로드 시작` button shrunk to ~80 % of the action-row width
  (4:1 stretch ratio); the new `폴더열기` button takes the remaining
  20 %. Both share the same 42 px minimum height.

### Build
- `ffmpeg.exe` continues to be bundled inside the onefile build (no
  external ffmpeg install required on target PCs).

## v1.1 — 2026-04-28

A large iteration on the v1.0 baseline: Fluent UI for the inputs and
buttons, in-app audio preview, colored buttons and dividers, inline
queue rename, and a meaningfully more polished overall feel.

### Added
- **Fluent UI** for primary widgets — `PushButton`, `PrimaryPushButton`,
  `LineEdit`, `ComboBox`, `CheckBox`, plus `InfoBar` toast notifications
  replacing every blocking `QMessageBox.warning/information/critical`.
- **Custom-painted icons** generated procedurally via `QPainter` at
  startup and saved under `%TEMP%`: download glyph, prev / play / pause /
  next, custom checkbox, dropdown chevron.
- **Per-card color identity** — each major card now has its own accent
  ribbon and title color: 다운로드 옵션 (purple), 다운로드 대기열
  (orange), 다운로드 (green).
- **Tinted secondary buttons** — every secondary action carries its own
  ghost-tint color (cyan / green / blue / pink / purple / amber / red /
  magenta) with hover-fill and pressed-saturated states.
- **Multi-color rainbow ribbon** between the left and right panes, with
  a drop-shadow glow that snaps to full brightness on hover and eases
  out over ~320 ms.
- **Audio preview** of any search result: itag-140 m4a is downloaded to
  a temporary cache, transcoded to mp3 with `ffmpeg` (sidesteps
  YouTube's iframe-embed restrictions), then played in-process via
  `QMediaPlayer`.
- **Audio player bar** under the search results: prev / gradient play /
  next buttons, click-to-jump seek bar, monospaced time label, autoplay
  toggle, vertical volume slider with a speaker glyph on the left.
- **Inline rename** for queued downloads — double-click a row or press
  the per-row pencil button to edit the filename in place; the custom
  name flows through to the file written by the download worker.
- **YouTube search suggestions** (autocomplete) via a custom dropdown
  widget. Replaces `QCompleter`, which crashes on Fluent's `LineEdit`.
- **Smooth pixel-precise wheel scrolling** with `OutCubic` easing on
  both the search-results list and the download queue.
- **Sentinel row** at the end of the search results that flips between
  three state-colored hints: scroll-down prompt (cyan), loading more
  (amber), and exhausted (soft red).
- **Configurable splitter** with deferred re-apply so the layout's
  initial pass can't silently override the requested ratio.
- Splitter now defaults to **69 % left / 31 % right**.

### Changed
- Default search batch is **10 results**; **5 more per scroll-end**.
- "찾아보기" → **"폴더위치"** (more descriptive Korean label).
- Download progress bar styling matches the player slider (cyan→blue
  gradient on the filled side).
- Download box title icon swapped from `⤓` to a simpler `↓` glyph.
- Volume slider visual track is uncolored — only the handle moves to
  indicate level (matches typical media-player conventions).

### Removed
- Inline video player (it was hitting YouTube error 152/153 on a
  significant share of videos and the watch-page workaround was too
  cluttered). Audio-only preview is the new default.
- The 단일 항목 `파일명 변경` row in the options card — replaced by the
  per-row inline rename in the queue.
- Unused `QCompleter` plumbing.

### Build
- Switched from `PyQt-Fluent-Widgets` ↔ `PyQt5` only; `PyQtWebEngine` is
  no longer a dependency.
- `PyInstaller` excludes ~40 unused `PyQt5` sub-modules (kept `QtXml`
  because qfluentwidgets needs it). Onefile build: ~46 MB.
- `build.bat` now `--collect-all qfluentwidgets qframelesswindow
  darkdetect` so all Fluent dependencies bundle correctly.

## v1.0 — 2026-04-27

Initial release.

### Added
- PyQt5 GUI (Tokyo Night dark theme), Korean locale.
- Search via `pytubefix`; paste-URL flow on the right pane.
- Download queue with checkbox-driven multi-select, video / audio
  format toggle, resolution picker, configurable destination, rename
  and bulk-prefix fields, animated progress bar.
- Custom-rendered logo (`logo.ico`, 7 resolutions, multi-res ICO).
- Single-file Windows exe via `PyInstaller`, ~39 MB.

[keep-a-changelog]: https://keepachangelog.com/en/1.1.0/
