//! Downloading the queue: one video after another, each reported to the page as it goes.
//!
//! * **Video**: yt-dlp downloads the picture and the sound and merges them into an `.mp4`.
//! * **Video only**: the picture alone, remuxed into `.mp4` without re-encoding.
//! * **Audio**: the best sound stream, then our ffmpeg encodes it to a 192 kbps `.mp3`.
//!
//! Each file is written under a temporary name in the output folder and renamed at the end, so a
//! cancelled or failed download leaves nothing half-written behind.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Instant;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::tools::Tools;
use crate::ytdlp::{self, PLAYER_CLIENTS, RETRY_CLIENTS};

/// The highest-bitrate sound first (usually Opus at 130 to 160 kbps), then AAC itag 140, then a
/// combined stream for tracks that publish no sound-only stream; ffmpeg drops its picture.
const AUDIO_FORMAT: &str = "bestaudio/140/best";
/// How much of one item's bar the download takes when an MP3 is encoded afterwards. For long
/// audio the encoding is the longer part (30 s of download against 80 s of encoding for a
/// two-hour album), so it gets the larger share.
const MP3_DOWNLOAD_SHARE: f64 = 0.4;
/// For a video the merge that follows is a quick stream copy.
const VIDEO_DOWNLOAD_SHARE: f64 = 0.9;

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub custom_name: Option<String>,
    #[serde(default)]
    pub duration: f64,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Options {
    /// `video`, `video-only` or `audio`
    pub mode: String,
    /// `best`, `lowest`, or a height: `2160`, `1440`, `1080`, `720`, `480`, `360`, `240`
    pub resolution: String,
    pub dest: String,
    /// Put in front of every title that was not renamed by hand.
    #[serde(default)]
    pub prefix: String,
    /// Added to the name of a video saved without sound, for example ` (video only)`.
    #[serde(default)]
    pub suffix: String,
}

impl Options {
    pub fn check(&self) -> Result<(), String> {
        if !["video", "video-only", "audio"].contains(&self.mode.as_str()) { return Err("Unknown format.".into()); }
        let known = ["best", "lowest"].contains(&self.resolution.as_str()) || self.resolution.parse::<u32>().is_ok();
        if !known { return Err("Unknown quality.".into()); }
        if self.dest.trim().is_empty() { return Err("Choose a folder to save to.".into()); }
        Ok(())
    }
    fn height(&self) -> Option<u32> { self.resolution.parse().ok() }
}

#[derive(Serialize, Clone)]
#[serde(tag = "type", rename_all = "kebab-case", rename_all_fields = "camelCase")]
enum Event<'a> {
    ItemStart { id: &'a str, index: usize, total: usize },
    /// `phase`: download, merge, encode, retry
    Progress { id: &'a str, fraction: f64, phase: &'a str },
    /// The picture is smaller than asked for.
    Downgraded { id: &'a str, want: u32, got: u32 },
    ItemDone { id: &'a str, ok: bool, path: Option<String>, error: Option<String>, cancelled: bool },
    Finished { done: usize, failed: usize, cancelled: bool },
}

fn emit(app: &AppHandle, event: Event) {
    let _ = app.emit("download", event);
}

enum Failure {
    Cancelled,
    Error { text: String, forbidden: bool },
}

impl Failure {
    fn plain(text: impl Into<String>) -> Self { Failure::Error { text: text.into(), forbidden: false } }
}

// ---------------------------------------------------------------- names
pub fn sanitize_filename(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    let mut gap = false;       // the last character written was a space
    let mut replaced = false;  // the last character written was an underscore for a forbidden one
    for c in name.chars() {
        if c.is_whitespace() {
            if !gap && !out.is_empty() { out.push(' '); }
            (replaced, gap) = (false, true);
        } else if matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control() {
            if !replaced { out.push('_'); }
            (replaced, gap) = (true, false);
        } else {
            out.push(c);
            (replaced, gap) = (false, false);
        }
    }
    // Windows drops trailing dots and spaces, which would make the name differ from what was asked.
    let trimmed: String = out.trim().trim_end_matches(['.', ' ']).chars().take(180).collect();
    let trimmed = trimmed.trim_end_matches(['.', ' ']).to_string();
    if trimmed.is_empty() { "video".into() } else { trimmed }
}

fn output_basename(item: &Item, options: &Options) -> String {
    let custom = item.custom_name.as_deref().map(str::trim).unwrap_or("");
    let prefix = options.prefix.trim();
    if !custom.is_empty() { sanitize_filename(custom) }
    else if !prefix.is_empty() { sanitize_filename(&format!("{prefix}_{}", item.title)) }
    else { sanitize_filename(&item.title) }
}

/// Shortens a name so the whole path stays within the 260 characters Explorer and many programs
/// can open, however deep the folder is. A long title loses its end, never its extension.
fn fit_name(dir: &Path, base: &str, ext: &str) -> String {
    // the folder, a separator, the name, " (99)", a dot and the extension
    let taken = dir.to_string_lossy().encode_utf16().count() + 1 + 5 + 1 + ext.len();
    let room = 255usize.saturating_sub(taken).max(20);
    let mut used = 0;
    let fitted: String = base.chars().take_while(|c| { used += c.len_utf16(); used <= room }).collect();
    let fitted = fitted.trim_end_matches(['.', ' ']);
    if fitted.is_empty() { "video".into() } else { fitted.to_string() }
}

/// `name.ext`, or `name (2).ext` and so on when that exists: nothing is overwritten.
pub fn unique_path(dir: &Path, base: &str, ext: &str) -> PathBuf {
    let base = &fit_name(dir, base, ext);
    let first = dir.join(format!("{base}.{ext}"));
    if !first.exists() { return first; }
    (2..).map(|n| dir.join(format!("{base} ({n}).{ext}"))).find(|path| !path.exists()).expect("a free name")
}

// ---------------------------------------------------------------- formats
fn height_filter(resolution: &str) -> String {
    resolution.parse::<u32>().map(|height| format!("[height<={height}]")).unwrap_or_default()
}

/// Above 1080p YouTube publishes only VP9 and AV1 (H.264 in mp4 stops at 1080p), so a preference
/// for mp4 would quietly cap those requests at 1080p. They are chosen by resolution alone and
/// ffmpeg puts the result into an `.mp4` afterwards.
fn resolution_first(resolution: &str) -> bool {
    resolution == "best" || resolution.parse::<u32>().map(|height| height > 1080).unwrap_or(false)
}

/// Picture and sound. yt-dlp binds `+` tighter than `/` and tries the alternatives from left to
/// right, so each one is a complete pair (or a combined stream): `bestvideo` on its own would win
/// and give a silent file.
pub fn merged_format(resolution: &str) -> String {
    if resolution == "lowest" {
        return "worstvideo[ext=mp4]+worstaudio[ext=m4a]/worstvideo[ext=mp4]+worstaudio/worstvideo+worstaudio/worst[ext=mp4]/worst".into();
    }
    let h = height_filter(resolution);
    if resolution_first(resolution) {
        // m4a sound first so the mp4 carries AAC, which every player reads.
        return format!("bestvideo{h}+bestaudio[ext=m4a]/bestvideo{h}+bestaudio/best{h}/best");
    }
    format!("bestvideo[ext=mp4]{h}+140/bestvideo[ext=mp4]{h}+bestaudio[ext=m4a]/bestvideo{h}+bestaudio/best[ext=mp4]{h}/best{h}/best")
}

/// The picture alone, with a combined stream as the fallback for locked videos.
pub fn video_only_format(resolution: &str) -> String {
    if resolution == "lowest" { return "worstvideo[ext=mp4]/worstvideo/worst[ext=mp4]/worst".into(); }
    let h = height_filter(resolution);
    if resolution_first(resolution) { return format!("bestvideo{h}/best{h}/best"); }
    format!("bestvideo[ext=mp4]{h}/bestvideo{h}/best[ext=mp4]{h}/best{h}/best")
}

// X and Instagram publish a few sizes of one video, often in portrait. A `[height<=1080]` filter
// would turn a 1080 × 1920 reel into 540 × 960, so the size is asked for through the sort
// instead: `res` is the smaller side, and `res:1080` prefers the largest at or under 1080.
pub fn site_merged_format(resolution: &str) -> String {
    if resolution == "lowest" { merged_format(resolution) } else { "bestvideo+bestaudio/best".into() }
}

pub fn site_video_only_format(resolution: &str) -> String {
    if resolution == "lowest" { video_only_format(resolution) } else { "bestvideo/best".into() }
}

pub fn site_sort(resolution: &str) -> String {
    match resolution.parse::<u32>() { Ok(height) => format!("proto,res:{height}"), Err(_) => "proto".into() }
}

// ---------------------------------------------------------------- one yt-dlp download
struct Fetch<'a> {
    tools: &'a Tools,
    cancel: &'a Arc<AtomicBool>,
    /// What reaches the video: `--` and its link, with what picks it out of a post.
    target: &'a [String],
    /// Whether YouTube's player clients apply.
    youtube: bool,
    format: &'a str,
    /// The format sort, `-S`.
    sort: &'a str,
    dir: &'a Path,
    /// The temporary file name without its extension.
    stem: &'a str,
    /// What puts the result into an `.mp4`: `--merge-output-format mp4`, `--remux-video mp4`
    container: &'a [&'a str],
}

struct Fetched {
    path: PathBuf,
    height: u32,
    width: u32,
    duration: f64,
}

/// Adds up the streams of one download (picture, then sound) into one fraction.
#[derive(Default)]
struct Meter {
    /// Bytes of each stream, where YouTube says.
    sizes: Vec<Option<f64>>,
    stream: usize,
    format: String,
}

impl Meter {
    fn fraction(&mut self, format: &str, downloaded: f64, total: f64) -> f64 {
        if !self.format.is_empty() && self.format != format { self.stream += 1; }
        self.format = format.to_string();
        let count = self.sizes.len().max(1);
        let stream = self.stream.min(count - 1);
        let known: Option<Vec<f64>> = self.sizes.iter().copied().collect();
        match known.filter(|sizes| sizes.iter().sum::<f64>() > 0.0) {
            Some(sizes) => {
                let before: f64 = sizes[..stream].iter().sum();
                ((before + downloaded.min(sizes[stream])) / sizes.iter().sum::<f64>()).clamp(0.0, 1.0)
            }
            None => {
                let part = if total > 0.0 { (downloaded / total).clamp(0.0, 1.0) } else { 0.0 };
                (stream as f64 + part) / count as f64
            }
        }
    }
    fn last_stream(&self) -> bool { self.stream + 1 >= self.sizes.len().max(1) }
}

fn ytdlp_download(job: &Fetch, client: Option<&str>) -> Command {
    let mut command = ytdlp::command(job.tools);
    command.args(["--newline", "--progress", "--socket-timeout", "20", "--retries", "3", "--fragment-retries", "3",
        "--force-overwrites", "--no-continue", "--match-filters", "!is_live",
        // yt-dlp ranks the codec above the protocol, so a VP9 stream over HLS used to beat the
        // H.264 one over https at the same height: a 583 MB download became 885 MB in fragments.
        // Putting the protocol first restores plain https; the rest keeps yt-dlp's order.
        "-S", job.sort, "-f", job.format]);
    player_clients(&mut command, job, client);
    command.args(job.container);
    command.args(["--progress-template", "download:UTDL-P %(progress.status)s %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s %(info.format_id)s",
        "--print", "before_dl:UTDL-INFO %(.{duration,height,width})j",
        "--print", "before_dl:UTDL-SIZES %(requested_formats.:.{filesize,filesize_approx})j",
        "--print", "after_move:UTDL-DONE %(.{filepath,height,width})j", "-o"]);
    command.arg(format!("{}.%(ext)s", ytdlp::escape_template(&job.dir.join(job.stem).to_string_lossy())));
    command.args(job.target);
    command
}

fn player_clients(command: &mut Command, job: &Fetch, client: Option<&str>) {
    if !job.youtube { return; }
    command.arg("--extractor-args").arg(match client { Some(client) => format!("youtube:player_client={client}"), None => PLAYER_CLIENTS.into() });
}

fn fetch(job: &Fetch, client: Option<&str>, on_progress: &mut dyn FnMut(f64)) -> Result<Fetched, Failure> {
    let mut meter = Meter::default();
    let (mut saved, mut height, mut width, mut duration) = (None::<PathBuf>, 0u32, 0u32, 0f64);
    let dimension = |value: &serde_json::Value, key: &str| value.get(key).and_then(|v| v.as_u64()).map(|n| n as u32);
    let number = |text: &str| text.parse::<f64>().unwrap_or(0.0);
    let outcome = ytdlp::run(ytdlp_download(job, client), job.cancel, |line| {
        if let Some(rest) = line.strip_prefix("UTDL-P ") {
            let parts: Vec<&str> = rest.split_whitespace().collect();
            if parts.len() < 5 { return; }
            let total = if number(parts[2]) > 0.0 { number(parts[2]) } else { number(parts[3]) };
            let mut fraction = meter.fraction(parts[4], number(parts[1]), total);
            // The very end is kept for the merge: 1 is only reported once the last stream is in.
            if parts[0] == "finished" && meter.last_stream() { fraction = 1.0; } else { fraction = fraction.min(0.995); }
            on_progress(fraction);
        } else if let Some(rest) = line.strip_prefix("UTDL-INFO ") {
            if let Ok(value) = serde_json::from_str::<serde_json::Value>(rest) {
                duration = value.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0);
                height = dimension(&value, "height").unwrap_or(0);
                width = dimension(&value, "width").unwrap_or(0);
            }
        } else if let Some(rest) = line.strip_prefix("UTDL-SIZES ") {
            if let Ok(serde_json::Value::Array(list)) = serde_json::from_str(rest) {
                meter.sizes = list.iter().map(|format| {
                    ["filesize", "filesize_approx"].iter().find_map(|key| format.get(key).and_then(|v| v.as_f64())).filter(|size| *size > 0.0)
                }).collect();
            }
        } else if let Some(rest) = line.strip_prefix("UTDL-DONE ") {
            if let Ok(value) = serde_json::from_str::<serde_json::Value>(rest) {
                saved = value.get("filepath").and_then(|v| v.as_str()).map(PathBuf::from);
                if let Some(got) = dimension(&value, "height") { height = got; }
                if let Some(got) = dimension(&value, "width") { width = got; }
            }
        }
    }).map_err(Failure::plain)?;
    if outcome.cancelled {
        ytdlp::remove_leftovers(job.dir, job.stem);
        return Err(Failure::Cancelled);
    }
    match saved.filter(|path| path.is_file()) {
        Some(path) => Ok(Fetched { path, height, width, duration }),
        None => {
            ytdlp::remove_leftovers(job.dir, job.stem);
            Err(if outcome.success {
                Failure::plain("This is a live stream; it can be downloaded once it has ended.")
            } else {
                Failure::Error { text: ytdlp::error_text(&outcome.stderr), forbidden: outcome.stderr.contains("HTTP Error 403") }
            })
        }
    }
}

/// The height one client would deliver for this format, without downloading anything: 0 when it
/// cannot satisfy the format at all. One round-trip, cheap next to a download of gigabytes.
fn probe_height(job: &Fetch, client: Option<&str>) -> u32 {
    let mut command = ytdlp::command(job.tools);
    command.args(["--simulate", "--socket-timeout", "15", "-S", "proto", "-f", job.format, "--print", "%(height|0)s"]);
    player_clients(&mut command, job, client);
    command.args(job.target);
    let mut height = 0;
    let _ = ytdlp::run(command, job.cancel, |line| { if let Ok(value) = line.trim().parse::<u32>() { height = value; } });
    height
}

/// YouTube answers 403 for one client's media links (expired, an unsolved challenge, a flagged
/// address) while another client's still work. The links come from the extraction, so a plain
/// retry cannot help; extracting again with a single client mints new ones.
///
/// The catch is that a fallback client can "succeed" at a far lower quality: YouTube keeps
/// stripping the DASH links from one client after another, leaving the 360p combined stream, and
/// which clients are affected changes with every yt-dlp release. So no ranking is trusted. What
/// the pooled extraction can reach is probed first, and a client that falls short of it is
/// skipped; the first error is better than a file that ignores the requested resolution.
fn retry_after_403(job: &Fetch, first: Failure, on_progress: &mut dyn FnMut(f64)) -> Result<Fetched, Failure> {
    let want = probe_height(job, None);
    for client in RETRY_CLIENTS {
        if job.cancel.load(Ordering::Relaxed) { return Err(Failure::Cancelled); }
        if want > 0 && probe_height(job, Some(client)) < want { continue; }
        match fetch(job, Some(client), on_progress) {
            Ok(fetched) => return Ok(fetched),
            Err(Failure::Cancelled) => return Err(Failure::Cancelled),
            Err(Failure::Error { .. }) => continue,
        }
    }
    Err(first)
}

// ---------------------------------------------------------------- ffmpeg
/// Encodes to MP3 and reports how far along the sound it is. ffmpeg writes `key=value` lines to
/// its output with `-progress`; `out_time_us` is the position reached.
fn encode_mp3(tools: &Tools, cancel: &Arc<AtomicBool>, input: &Path, output: &Path, duration: f64, on_progress: &mut dyn FnMut(f64)) -> Result<(), Failure> {
    let mut command = Command::new(&tools.ffmpeg);
    command.args(["-progress", "pipe:1", "-nostats", "-y", "-loglevel", "error", "-i"]).arg(input)
        .args(["-vn", "-acodec", "libmp3lame", "-b:a", "192k"]).arg(output);
    let outcome = ytdlp::run(command, cancel, |line| {
        let Some(position) = line.strip_prefix("out_time_us=").and_then(|value| value.trim().parse::<f64>().ok()) else { return };
        if duration > 0.0 && position >= 0.0 { on_progress((position / 1e6 / duration).clamp(0.0, 1.0)); }
    }).map_err(Failure::plain)?;
    if outcome.cancelled { return Err(Failure::Cancelled); }
    if !outcome.success {
        let detail: String = outcome.stderr.trim().chars().take(400).collect();
        return Err(Failure::plain(format!("ffmpeg could not encode the MP3: {detail}")));
    }
    Ok(())
}

// ---------------------------------------------------------------- one item
struct Batch<'a> {
    app: &'a AppHandle,
    tools: &'a Tools,
    options: &'a Options,
    cancel: &'a Arc<AtomicBool>,
}

fn download_item(batch: &Batch, item: &Item, number: usize) -> Result<PathBuf, Failure> {
    let (app, tools, options, cancel) = (batch.app, batch.tools, batch.options, batch.cancel);
    let target = ytdlp::media_args(&item.id).ok_or_else(|| Failure::plain("This is not a video the app can open."))?;
    let youtube = ytdlp::is_youtube_id(&item.id);
    let dir = PathBuf::from(options.dest.trim());
    fs::create_dir_all(&dir).map_err(|e| Failure::plain(format!("Cannot write to {}: {e}", dir.display())))?;
    let base = output_basename(item, options);
    let stem = format!("_utdl_{}_{number}", std::process::id());
    ytdlp::remove_leftovers(&dir, &stem);

    // Progress events are thinned out: at most one every 80 ms, or when the phase changes.
    let mut last = (Instant::now(), -1.0f64, "");
    let mut report = |fraction: f64, phase: &'static str| {
        let due = phase != last.2 || fraction >= 1.0 || (last.0.elapsed().as_millis() >= 80 && (fraction - last.1).abs() >= 0.002);
        if due {
            last = (Instant::now(), fraction, phase);
            emit(app, Event::Progress { id: &item.id, fraction, phase });
        }
    };
    report(0.0, "download");

    let audio = options.mode == "audio";
    let (format, container, share): (String, &[&str], f64) = match options.mode.as_str() {
        "audio" => (AUDIO_FORMAT.into(), &[], MP3_DOWNLOAD_SHARE),
        "video-only" if youtube => (video_only_format(&options.resolution), &["--remux-video", "mp4"], 1.0),
        "video-only" => (site_video_only_format(&options.resolution), &["--remux-video", "mp4"], 1.0),
        // A locked video may come as one combined stream; that is put into an .mp4 as well.
        _ if youtube => (merged_format(&options.resolution), &["--merge-output-format", "mp4", "--remux-video", "mp4"], VIDEO_DOWNLOAD_SHARE),
        _ => (site_merged_format(&options.resolution), &["--merge-output-format", "mp4", "--remux-video", "mp4"], VIDEO_DOWNLOAD_SHARE),
    };
    let sort = if youtube || audio { "proto".to_string() } else { site_sort(&options.resolution) };
    let job = Fetch { tools, cancel, target: &target, youtube, format: &format, sort: &sort, dir: &dir, stem: &stem, container };
    let mut on_download = |fraction: f64| {
        let merging = fraction >= 1.0 && share < 1.0 && !audio;
        report(fraction * share, if merging { "merge" } else { "download" });
    };
    let fetched = match fetch(&job, None, &mut on_download) {
        Err(first @ Failure::Error { forbidden: true, .. }) if youtube => {
            emit(app, Event::Progress { id: &item.id, fraction: 0.0, phase: "retry" });
            retry_after_403(&job, first, &mut on_download)?
        }
        other => other?,
    };

    let finish = |from: &Path, to: &Path| fs::rename(from, to).map_err(|e| {
        ytdlp::remove_leftovers(&dir, &stem);
        Failure::plain(format!("Could not name the file {}: {e}", to.display()))
    });
    if audio {
        report(share, "encode");
        let encoded = dir.join(format!("{stem}.mp3"));
        let duration = if fetched.duration > 0.0 { fetched.duration } else { item.duration };
        let result = encode_mp3(tools, cancel, &fetched.path, &encoded, duration, &mut |fraction| report(share + fraction * (1.0 - share), "encode"));
        let _ = fs::remove_file(&fetched.path);
        result.inspect_err(|_| ytdlp::remove_leftovers(&dir, &stem))?;
        let target = unique_path(&dir, &base, "mp3");
        finish(&encoded, &target)?;
        return Ok(target);
    }

    // A smaller picture than asked for is said out loud instead of leaving an unexplained small
    // file: YouTube can block every client that publishes the full ladder. (On X and Instagram a
    // small video is simply small, so "best" is not questioned there, and a portrait video is
    // measured by its width, as 1080p means a 1080 × 1920 reel.)
    let want = options.height().unwrap_or(0);
    let got = if youtube || fetched.width == 0 { fetched.height } else { fetched.height.min(fetched.width) };
    if got > 0 && ((want > 0 && got < want) || (youtube && options.resolution == "best" && got <= 360)) {
        emit(app, Event::Downgraded { id: &item.id, want, got });
    }
    let name = if options.mode == "video-only" { sanitize_filename(&format!("{base}{}", options.suffix)) } else { base };
    let extension = fetched.path.extension().and_then(|e| e.to_str()).unwrap_or("mp4").to_string();
    let target = unique_path(&dir, &name, &extension);
    finish(&fetched.path, &target)?;
    Ok(target)
}

/// Tells the page that the batch is over. Sent by the caller once a new batch may be started.
pub fn finished(app: &AppHandle, (done, failed): (usize, usize), cancelled: bool) {
    emit(app, Event::Finished { done, failed, cancelled });
}

/// Downloads the items in order and tells the page about each. A failed item does not stop the
/// rest; cancelling does. Returns how many were saved and how many failed.
pub fn run_batch(app: &AppHandle, tools: &Tools, items: &[Item], options: &Options, cancel: &Arc<AtomicBool>) -> (usize, usize) {
    let batch = Batch { app, tools, options, cancel };
    let (mut done, mut failed) = (0, 0);
    for (index, item) in items.iter().enumerate() {
        if cancel.load(Ordering::Relaxed) { break; }
        emit(app, Event::ItemStart { id: &item.id, index, total: items.len() });
        match download_item(&batch, item, index) {
            Ok(path) => {
                done += 1;
                emit(app, Event::Progress { id: &item.id, fraction: 1.0, phase: "download" });
                emit(app, Event::ItemDone { id: &item.id, ok: true, path: Some(path.to_string_lossy().into_owned()), error: None, cancelled: false });
            }
            Err(Failure::Cancelled) => {
                emit(app, Event::ItemDone { id: &item.id, ok: false, path: None, error: None, cancelled: true });
                break;
            }
            Err(Failure::Error { text, .. }) => {
                failed += 1;
                crate::tools::log(app, &format!("download {} failed: {text}", item.id));
                emit(app, Event::ItemDone { id: &item.id, ok: false, path: None, error: Some(text), cancelled: false });
            }
        }
    }
    (done, failed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names() {
        assert_eq!(sanitize_filename(r#"a/b\c:d*e?f"g<h>i|j"#), "a_b_c_d_e_f_g_h_i_j");
        assert_eq!(sanitize_filename("  two   spaces\tand\nlines  "), "two spaces and lines");
        assert_eq!(sanitize_filename("what???"), "what_");
        assert_eq!(sanitize_filename("ends with dots..."), "ends with dots");
        assert_eq!(sanitize_filename("한글 제목 🎵"), "한글 제목 🎵");
        assert_eq!(sanitize_filename(" . "), "video");
        assert_eq!(sanitize_filename(&"가".repeat(300)).chars().count(), 180);
    }

    #[test]
    fn basenames() {
        let item = |custom: Option<&str>| Item { id: "x".into(), title: "Song: A/B".into(), custom_name: custom.map(String::from), duration: 0.0 };
        let options = |prefix: &str| Options { mode: "video".into(), resolution: "best".into(), dest: "d".into(), prefix: prefix.into(), suffix: String::new() };
        assert_eq!(output_basename(&item(None), &options("")), "Song_ A_B");
        assert_eq!(output_basename(&item(None), &options(" live ")), "live_Song_ A_B");
        assert_eq!(output_basename(&item(Some(" mine ")), &options("live")), "mine");
        assert_eq!(output_basename(&item(Some("  ")), &options("")), "Song_ A_B");
    }

    #[test]
    fn short_enough() {
        let deep = PathBuf::from(format!(r"C:\{}", "folder\\".repeat(25)));   // 178 characters
        let name = fit_name(&deep, &"가나다 ".repeat(40), "mp4");
        assert!(deep.join(format!("{name} (99).mp4")).to_string_lossy().encode_utf16().count() <= 260, "{name}");
        assert!(name.chars().count() >= 20 && !name.ends_with(' '));
        assert_eq!(fit_name(Path::new(r"C:\Videos"), "A normal title", "mp3"), "A normal title");
        // a folder that is itself too deep still gets a usable name
        assert_eq!(fit_name(&PathBuf::from("x".repeat(300)), &"a".repeat(50), "mp4").len(), 20);
    }

    #[test]
    fn free_names() {
        let dir = std::env::temp_dir().join(format!("utdl-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        assert_eq!(unique_path(&dir, "a", "mp3"), dir.join("a.mp3"));
        fs::write(dir.join("a.mp3"), b"x").unwrap();
        assert_eq!(unique_path(&dir, "a", "mp3"), dir.join("a (2).mp3"));
        fs::write(dir.join("a (2).mp3"), b"x").unwrap();
        assert_eq!(unique_path(&dir, "a", "mp3"), dir.join("a (3).mp3"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn formats() {
        assert_eq!(merged_format("720"), "bestvideo[ext=mp4][height<=720]+140/bestvideo[ext=mp4][height<=720]+bestaudio[ext=m4a]/bestvideo[height<=720]+bestaudio/best[ext=mp4][height<=720]/best[height<=720]/best");
        assert_eq!(merged_format("2160"), "bestvideo[height<=2160]+bestaudio[ext=m4a]/bestvideo[height<=2160]+bestaudio/best[height<=2160]/best");
        assert_eq!(merged_format("best"), "bestvideo+bestaudio[ext=m4a]/bestvideo+bestaudio/best/best");
        assert!(merged_format("lowest").starts_with("worstvideo[ext=mp4]+worstaudio[ext=m4a]/"));
        assert_eq!(video_only_format("1080"), "bestvideo[ext=mp4][height<=1080]/bestvideo[height<=1080]/best[ext=mp4][height<=1080]/best[height<=1080]/best");
        assert_eq!(video_only_format("1440"), "bestvideo[height<=1440]/best[height<=1440]/best");
        // every alternative of a merged format carries sound
        for resolution in ["best", "lowest", "2160", "1080", "360"] {
            for alternative in merged_format(resolution).split('/') {
                assert!(alternative.contains('+') || alternative.starts_with("best") && !alternative.starts_with("bestvideo") || alternative.starts_with("worst") && !alternative.starts_with("worstvideo"), "{alternative}");
            }
        }
    }

    #[test]
    fn meter() {
        // sizes known: the picture is 3/4 of the bytes
        let mut meter = Meter { sizes: vec![Some(300.0), Some(100.0)], ..Default::default() };
        assert_eq!(meter.fraction("137", 150.0, 300.0), 0.375);
        assert!(!meter.last_stream());
        assert_eq!(meter.fraction("140", 50.0, 100.0), 0.875);
        assert!(meter.last_stream());
        // sizes unknown: the streams count the same
        let mut meter = Meter { sizes: vec![None, Some(100.0)], ..Default::default() };
        assert_eq!(meter.fraction("137", 150.0, 300.0), 0.25);
        assert_eq!(meter.fraction("140", 100.0, 100.0), 1.0);
        // one stream, nothing announced
        let mut meter = Meter::default();
        assert_eq!(meter.fraction("251", 1.0, 4.0), 0.25);
        assert!(meter.last_stream());
        assert_eq!(meter.fraction("251", 9.0, 0.0), 0.0);
    }

    #[test]
    fn options() {
        let options = |mode: &str, resolution: &str, dest: &str| Options { mode: mode.into(), resolution: resolution.into(), dest: dest.into(), prefix: String::new(), suffix: String::new() };
        assert!(options("video", "best", "d").check().is_ok());
        assert!(options("audio", "720", "d").check().is_ok());
        assert!(options("gif", "best", "d").check().is_err());
        assert!(options("video", "huge", "d").check().is_err());
        assert!(options("video", "best", " ").check().is_err());
    }
}
