//! Everything short that yt-dlp does for the page: searching, reading a link, fetching the
//! audio for a preview. The long job, downloading the queue, is in `download.rs`.
//!
//! yt-dlp is run as a program and read line by line. What it prints is asked for as JSON
//! (`%(...)j`), which is plain ASCII, so titles in any script survive the pipe.

use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;

use crate::tools::Tools;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// yt-dlp pools the formats of every listed client, so a dead client costs a round-trip and a
/// degraded one can spoil the selection. `default` carries the full ladder up to 2160p; `tv`,
/// `mweb` and `web_embedded` get past age gates and embed restrictions; `android` stays last, as
/// the last resort for Music Premium locks (it often serves 360p only).
pub const PLAYER_CLIENTS: &str = "youtube:player_client=default,tv,mweb,web_embedded,android";

/// Tried one at a time after an HTTP 403. Which of them still serves every resolution changes
/// from one yt-dlp release to the next, so this is not a ranking: each is probed first and
/// skipped when it cannot reach what the pooled extraction reached (see `download.rs`).
pub const RETRY_CLIENTS: [&str; 6] = ["visionos", "android_vr", "tv", "web_safari", "mweb", "android"];

/// The tool processes that are running, so they can be stopped when the app closes.
static CHILDREN: Mutex<Vec<u32>> = Mutex::new(Vec::new());

pub fn hide_window(command: &mut Command) {
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; command.creation_flags(CREATE_NO_WINDOW); }
    #[cfg(not(windows))]
    { let _ = command; }
}

/// Stops a process and everything it started (yt-dlp runs ffmpeg and QuickJS).
pub fn kill_tree(pid: u32) {
    #[cfg(windows)]
    {
        let mut command = Command::new("taskkill");
        command.args(["/pid", &pid.to_string(), "/t", "/f"]).stdout(Stdio::null()).stderr(Stdio::null());
        hide_window(&mut command);
        let _ = command.status();
    }
    #[cfg(not(windows))]
    { let _ = Command::new("kill").args(["-9", &pid.to_string()]).status(); }
}

pub fn kill_all() {
    let pids: Vec<u32> = CHILDREN.lock().unwrap_or_else(|e| e.into_inner()).drain(..).collect();
    for pid in pids { kill_tree(pid); }
}

pub struct Outcome {
    pub success: bool,
    pub cancelled: bool,
    pub stderr: String,
}

/// Runs a tool to its end, handing each line it prints to `on_line`. Setting `cancel` stops it.
pub fn run(mut command: Command, cancel: &Arc<AtomicBool>, mut on_line: impl FnMut(&str)) -> Result<Outcome, String> {
    command.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    hide_window(&mut command);
    let mut child = command.spawn().map_err(|e| format!("Could not start {}: {e}", command.get_program().to_string_lossy()))?;
    let pid = child.id();
    CHILDREN.lock().unwrap_or_else(|e| e.into_inner()).push(pid);

    let mut stderr = child.stderr.take().expect("piped stderr");
    let errors = std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = stderr.read_to_end(&mut bytes);
        String::from_utf8_lossy(&bytes).into_owned()
    });
    let finished = Arc::new(AtomicBool::new(false));
    let watcher = {
        let (finished, cancel) = (finished.clone(), cancel.clone());
        std::thread::spawn(move || {
            while !finished.load(Ordering::Relaxed) {
                if cancel.load(Ordering::Relaxed) { kill_tree(pid); return true; }
                std::thread::sleep(Duration::from_millis(80));
            }
            false
        })
    };

    // Lines are read as bytes: a stray byte that is not UTF-8 must not end the reading, or the
    // tool would block on a full pipe.
    let mut reader = BufReader::new(child.stdout.take().expect("piped stdout"));
    let mut line = Vec::new();
    loop {
        line.clear();
        match reader.read_until(b'\n', &mut line) {
            Ok(0) | Err(_) => break,
            Ok(_) => on_line(String::from_utf8_lossy(&line).trim_end_matches(['\r', '\n'])),
        }
    }
    let status = child.wait();
    finished.store(true, Ordering::Relaxed);
    let killed = watcher.join().unwrap_or(false);
    let stderr = errors.join().unwrap_or_default();
    CHILDREN.lock().unwrap_or_else(|e| e.into_inner()).retain(|other| *other != pid);
    Ok(Outcome {
        success: status.map(|s| s.success()).unwrap_or(false),
        cancelled: killed || cancel.load(Ordering::Relaxed),
        stderr,
    })
}

/// yt-dlp with what every call needs: no colours, UTF-8, the user's own yt-dlp settings left out,
/// QuickJS for YouTube's player challenges and our ffmpeg.
pub fn command(tools: &Tools) -> Command {
    let mut command = Command::new(&tools.ytdlp);
    command.args(["--ignore-config", "--no-colors", "--no-warnings", "--encoding", "utf-8", "--no-playlist"]);
    command.arg("--js-runtimes").arg(format!("quickjs:{}", tools.qjs.display()));
    command.arg("--ffmpeg-location").arg(tools.ffmpeg.parent().unwrap_or(Path::new(".")));
    command
}

/// What went wrong, from what yt-dlp wrote: its last `ERROR:` line without the prefix.
pub fn error_text(stderr: &str) -> String {
    let lines: Vec<&str> = stderr.lines().map(str::trim).filter(|line| !line.is_empty()).collect();
    let line = lines.iter().rev().find(|line| line.starts_with("ERROR:")).or(lines.last()).copied().unwrap_or("yt-dlp stopped without saying why.");
    let text = line.trim_start_matches("ERROR:").trim();
    // "[youtube] dQw4w9WgXcQ: Video unavailable" reads better without the tag in front.
    let text = match text.strip_prefix('[').and_then(|rest| rest.split_once("]: ").or(rest.split_once("] "))) {
        Some((_, rest)) => rest.split_once(": ").filter(|(id, _)| is_video_id(id)).map(|(_, tail)| tail).unwrap_or(rest),
        None => text,
    };
    text.chars().take(400).collect()
}

pub fn is_video_id(text: &str) -> bool {
    (6..=20).contains(&text.len()) && text.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

pub fn watch_url(id: &str) -> String {
    format!("https://www.youtube.com/watch?v={id}")
}

/// A link the app accepts: http(s) on a YouTube host.
pub fn is_youtube_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    let rest = match lower.strip_prefix("https://").or_else(|| lower.strip_prefix("http://")) { Some(rest) => rest, None => return false };
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    let host = host.split('@').next_back().unwrap_or("").split(':').next().unwrap_or("");
    ["youtube.com", "youtu.be", "youtube-nocookie.com"].iter().any(|site| host == *site || host.ends_with(&format!(".{site}")))
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Video {
    pub id: String,
    pub title: String,
    pub author: String,
    /// Seconds; 0 when YouTube does not say (live streams).
    pub duration: u64,
    pub live: bool,
}

const FIELDS: &str = "%(.{id,title,channel,uploader,duration,live_status})j";

fn parse_video(line: &str) -> Option<Video> {
    let value: serde_json::Value = serde_json::from_str(line.trim()).ok()?;
    let text = |key: &str| value.get(key).and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty());
    let id = text("id").filter(|id| is_video_id(id))?.to_string();
    let live = matches!(text("live_status"), Some("is_live" | "is_upcoming"));
    Some(Video {
        title: text("title").unwrap_or("?").to_string(),
        author: text("channel").or(text("uploader")).unwrap_or("").to_string(),
        duration: value.get("duration").and_then(|v| v.as_f64()).map(|d| d.max(0.0).round() as u64).unwrap_or(0),
        id,
        live,
    })
}

/// Results `from..=to` (counted from 1) of a YouTube search. yt-dlp's search has no cursor, so
/// asking for more means asking for a longer list and keeping its tail; the extra cost is small
/// because YouTube answers twenty results per request anyway.
pub fn search(tools: &Tools, query: &str, from: u32, to: u32, cancel: &Arc<AtomicBool>) -> Result<Vec<Video>, String> {
    let mut command = command(tools);
    command.args(["--flat-playlist", "--socket-timeout", "12", "--playlist-items", &format!("{from}-{to}"), "--print", FIELDS, "--"]);
    command.arg(format!("ytsearch{to}:{query}"));
    let mut videos = Vec::new();
    let outcome = run(command, cancel, |line| videos.extend(parse_video(line)))?;
    if outcome.cancelled { return Err("Cancelled.".into()); }
    if !outcome.success && videos.is_empty() { return Err(error_text(&outcome.stderr)); }
    Ok(videos)
}

/// The video behind a link, or every video of a playlist link (at most 200).
pub fn info(tools: &Tools, url: &str, cancel: &Arc<AtomicBool>) -> Result<Vec<Video>, String> {
    let mut command = command(tools);
    command.args(["--flat-playlist", "--playlist-end", "200", "--socket-timeout", "15", "--extractor-args", PLAYER_CLIENTS, "--print", FIELDS, "--"]);
    command.arg(url.trim());
    let mut videos = Vec::new();
    let outcome = run(command, cancel, |line| videos.extend(parse_video(line)))?;
    if outcome.cancelled { return Err("Cancelled.".into()); }
    if videos.is_empty() {
        return Err(if outcome.success { "No video was found behind this link.".into() } else { error_text(&outcome.stderr) });
    }
    Ok(videos)
}

/// A preview that is already in the cache folder.
pub fn cached_preview(dir: &Path, id: &str) -> Option<PathBuf> {
    std::fs::read_dir(dir).ok()?.filter_map(Result::ok).map(|entry| entry.path()).find(|path| {
        let done = !matches!(path.extension().and_then(|e| e.to_str()), Some("part" | "ytdl" | "tmp"));
        done && path.file_stem().and_then(|s| s.to_str()) == Some(id) && path.metadata().map(|m| m.len() > 0).unwrap_or(false)
    })
}

/// Fetches a video's sound into the cache folder for the preview player and returns the file.
/// The page plays Opus and AAC as they come, so nothing is converted. A small stream is
/// preferred: a preview should start soon, also for a two-hour mix.
pub fn preview(tools: &Tools, dir: &Path, id: &str, cancel: &Arc<AtomicBool>) -> Result<PathBuf, String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("Cannot write to {}: {e}", dir.display()))?;
    if let Some(path) = cached_preview(dir, id) { return Ok(path); }
    let mut command = command(tools);
    command.args(["--socket-timeout", "15", "-f", "bestaudio[abr<=96]/bestaudio/140/best", "-S", "proto", "--match-filters", "!is_live",
        "--force-overwrites", "--no-continue", "--print", "after_move:%(filepath)j", "-o"]);
    command.arg(format!("{}.%(ext)s", escape_template(&dir.join(id).to_string_lossy())));
    command.arg("--").arg(watch_url(id));
    let mut saved = None;
    let outcome = run(command, cancel, |line| {
        if let Ok(path) = serde_json::from_str::<String>(line.trim()) { saved = Some(PathBuf::from(path)); }
    })?;
    if outcome.cancelled {
        remove_leftovers(dir, id);
        return Err("Cancelled.".into());
    }
    match saved.filter(|path| path.is_file()).or_else(|| cached_preview(dir, id)) {
        Some(path) => Ok(path),
        None if outcome.success => Err("A live stream cannot be previewed.".into()),
        None => { remove_leftovers(dir, id); Err(error_text(&outcome.stderr)) }
    }
}

/// yt-dlp reads `%` in an output path as the start of a field.
pub fn escape_template(path: &str) -> String {
    path.replace('%', "%%")
}

/// Removes what an interrupted download left behind: files in `dir` whose name starts with `stem`.
pub fn remove_leftovers(dir: &Path, stem: &str) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.filter_map(Result::ok) {
        if entry.file_name().to_string_lossy().starts_with(stem) && entry.path().is_file() { let _ = std::fs::remove_file(entry.path()); }
    }
}

fn percent_encode(text: &str) -> String {
    text.bytes().map(|b| match b {
        b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
        other => format!("%{other:02X}"),
    }).collect()
}

/// YouTube's search suggestions for what has been typed. Failures are silent: the suggestions
/// are a convenience and must never get in the way of typing.
pub fn suggest(query: &str) -> Vec<String> {
    let url = format!("https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&ie=UTF-8&oe=UTF-8&q={}", percent_encode(query));
    let agent: ureq::Agent = ureq::Agent::config_builder().user_agent("Mozilla/5.0").timeout_global(Some(Duration::from_secs(4))).build().new_agent();
    let Ok(mut response) = agent.get(&url).call() else { return vec![] };
    let Ok(bytes) = response.body_mut().read_to_vec() else { return vec![] };
    let Ok(value) = serde_json::from_str::<serde_json::Value>(&String::from_utf8_lossy(&bytes)) else { return vec![] };
    value.get(1).and_then(|list| list.as_array()).map(|list| {
        list.iter().filter_map(|item| item.as_str()).map(str::to_string).take(10).collect()
    }).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links() {
        assert!(is_youtube_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ"));
        assert!(is_youtube_url("https://youtu.be/dQw4w9WgXcQ?t=3"));
        assert!(is_youtube_url("HTTP://music.youtube.com/playlist?list=PL1"));
        assert!(!is_youtube_url("https://example.com/?u=youtube.com"));
        assert!(!is_youtube_url("https://notyoutube.com/watch"));
        assert!(!is_youtube_url("youtube.com/watch?v=x"));
        assert!(!is_youtube_url("--exec calc"));
    }

    #[test]
    fn results() {
        let video = parse_video(r#"{"id": "n61ULEU7CO0", "title": "Best of lofi", "channel": "Lofi Girl", "uploader": "x", "duration": 22258.4}"#).unwrap();
        assert_eq!((video.id.as_str(), video.author.as_str(), video.duration, video.live), ("n61ULEU7CO0", "Lofi Girl", 22258, false));
        let live = parse_video(r#"{"id": "rFZHOHl-L8A", "title": "radio", "uploader": "Lofi Girl", "live_status": "is_live"}"#).unwrap();
        assert_eq!((live.author.as_str(), live.duration, live.live), ("Lofi Girl", 0, true));
        assert!(parse_video(r#"{"id": "bad id!", "title": "x"}"#).is_none());
        assert!(parse_video("WARNING: something").is_none());
    }

    #[test]
    fn errors() {
        assert_eq!(error_text("WARNING: x\nERROR: [youtube] dQw4w9WgXcQ: Video unavailable\n"), "Video unavailable");
        assert_eq!(error_text("ERROR: unable to download video data: HTTP Error 403: Forbidden"), "unable to download video data: HTTP Error 403: Forbidden");
        assert_eq!(error_text(""), "yt-dlp stopped without saying why.");
    }

    #[test]
    fn encoding() {
        assert_eq!(percent_encode("a b&c"), "a%20b%26c");
        assert_eq!(percent_encode("가"), "%EA%B0%80");
        assert_eq!(escape_template(r"C:\100%\x"), r"C:\100%%\x");
    }
}
