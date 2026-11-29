//! Getting the download tools onto this PC, and keeping yt-dlp current.
//!
//! The installer carries only the window. Three programs do the work and are fetched on first
//! start into `tools\` in the app's data folder:
//!
//! * `ffmpeg.exe` and `qjs.exe` come as one archive from this app's GitHub release,
//!   `UT-Downloader-<version>-tools.7z`, with a `.sha256` file next to it. They change rarely.
//! * `yt-dlp\` is the unpacked `yt-dlp_win.zip` from yt-dlp's own latest release, checked against
//!   that release's `SHA2-256SUMS`. YouTube changes often, so the app looks for a newer yt-dlp on
//!   every start and replaces this folder by itself; no new version of the app is needed for that.

use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};

/// The tools archive this app needs: the app version whose release carries it. It only moves when
/// ffmpeg or QuickJS change, so an app update need not mean downloading them again.
pub const TOOLS_VERSION: &str = "2.0.0";
const DEFAULT_BASE: &str = "https://github.com/zeberity123/ut_downloader/releases/download/v{version}/";
const YTDLP_RELEASES: &str = "https://github.com/yt-dlp/yt-dlp/releases";
const YTDLP_ZIP: &str = "yt-dlp_win.zip";
/// Rough download sizes, for the page before the real ones are known.
const BUNDLE_BYTES: u64 = 30_000_000;
const YTDLP_BYTES: u64 = 24_000_000;

/// Where the three programs are.
#[derive(Clone)]
pub struct Tools {
    pub ytdlp: PathBuf,
    pub ffmpeg: PathBuf,
    pub qjs: PathBuf,
}

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Manifest {
    /// `TOOLS_VERSION` of the archive ffmpeg and QuickJS came from.
    pub bundle: String,
    /// The yt-dlp release, for example `2026.11.23`.
    pub ytdlp: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub ready: bool,
    pub installed: Option<Manifest>,
    pub tools_version: String,
    pub folder: String,
    pub nearby: Option<String>,
    pub download_bytes: u64,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub step: &'static str,  // bundle, ytdlp
    pub phase: &'static str, // download, verify, unpack
    pub done: u64,
    pub total: u64,
    pub rate: u64, // bytes per second, downloads only
}

pub fn bundle_name() -> String {
    format!("UT-Downloader-{TOOLS_VERSION}-tools.7z")
}

/// `UT_DOWNLOADER_TOOLS_BASE` points a test at another place than the GitHub release.
pub fn base_url() -> String {
    std::env::var("UT_DOWNLOADER_TOOLS_BASE").unwrap_or_else(|_| DEFAULT_BASE.replace("{version}", TOOLS_VERSION))
}

/// Where the app keeps what it downloads: the tools and the previews. `UT_DOWNLOADER_DATA_DIR`
/// moves it (and the preferences, see `config_dir`), which is how the window test gets a first start.
pub fn data_dir(app: &AppHandle) -> Option<PathBuf> {
    match std::env::var_os("UT_DOWNLOADER_DATA_DIR") {
        Some(dir) if !dir.is_empty() => Some(PathBuf::from(dir)),
        _ => app.path().app_local_data_dir().ok(),
    }
}

/// Where the preferences and the log are.
pub fn config_dir(app: &AppHandle) -> Option<PathBuf> {
    match std::env::var_os("UT_DOWNLOADER_DATA_DIR") {
        Some(dir) if !dir.is_empty() => Some(PathBuf::from(dir).join("config")),
        _ => app.path().app_config_dir().ok(),
    }
}

pub fn tools_dir(app: &AppHandle) -> Option<PathBuf> {
    data_dir(app).map(|dir| dir.join("tools"))
}

fn paths(dir: &Path) -> Tools {
    Tools { ytdlp: dir.join("yt-dlp").join("yt-dlp.exe"), ffmpeg: dir.join("ffmpeg.exe"), qjs: dir.join("qjs.exe") }
}

pub fn manifest(dir: &Path) -> Option<Manifest> {
    fs::read_to_string(dir.join("tools.json")).ok().and_then(|text| serde_json::from_str(&text).ok())
}

fn write_manifest(dir: &Path, manifest: &Manifest) -> Result<(), String> {
    let text = serde_json::to_vec_pretty(manifest).map_err(|e| e.to_string())?;
    fs::write(dir.join("tools.json"), text).map_err(|e| format!("Cannot write to {}: {e}", dir.display()))
}

/// The tools, when all three are in place and match this version of the app.
pub fn locate(app: &AppHandle) -> Option<Tools> {
    let dir = tools_dir(app)?;
    let tools = paths(&dir);
    let complete = tools.ytdlp.is_file() && tools.ffmpeg.is_file() && tools.qjs.is_file();
    (complete && manifest(&dir)?.bundle == TOOLS_VERSION).then_some(tools)
}

/// A tools archive that is already on this PC: next to the app, in Downloads, or (a debug build)
/// in the repository's `dist\`.
pub fn nearby() -> Option<PathBuf> {
    let name = bundle_name();
    let mut folders = vec![];
    if let Some(exe) = std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)) {
        folders.push(exe.clone());
        if let Some(parent) = exe.parent() { folders.push(parent.to_path_buf()); }
    }
    if let Some(home) = std::env::var_os("USERPROFILE") { folders.push(PathBuf::from(home).join("Downloads")); }
    if cfg!(debug_assertions) { folders.push(Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("dist")); }
    folders.into_iter().map(|dir| dir.join(&name)).find(|path| path.is_file())
}

pub fn status(app: &AppHandle) -> Status {
    let dir = tools_dir(app).unwrap_or_default();
    let nearby = if std::env::var_os("UT_DOWNLOADER_TOOLS_BASE").is_some() { None } else { nearby() };
    Status {
        ready: locate(app).is_some(),
        installed: manifest(&dir),
        tools_version: TOOLS_VERSION.into(),
        folder: dir.to_string_lossy().into_owned(),
        download_bytes: YTDLP_BYTES + if nearby.is_some() { 0 } else { BUNDLE_BYTES },
        nearby: nearby.map(|path| path.to_string_lossy().into_owned()),
    }
}

fn emit(app: &AppHandle, progress: Progress) {
    let _ = app.emit("tools-progress", progress);
}

fn cancelled(cancel: &AtomicBool) -> Result<(), String> {
    if cancel.load(Ordering::Relaxed) { Err("Cancelled.".into()) } else { Ok(()) }
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .user_agent(concat!("ut-downloader/", env!("CARGO_PKG_VERSION")))
        .timeout_connect(Some(Duration::from_secs(15)))
        .timeout_recv_response(Some(Duration::from_secs(30)))
        .build()
        .new_agent()
}

fn get_text(url: &str) -> Option<String> {
    agent().get(url).call().ok()?.body_mut().read_to_string().ok()
}

/// The expected SHA-256 from the `.sha256` file next to the archive (online or on disk).
fn expected_hash(source: &str) -> Option<String> {
    let text = if source.starts_with("http") { get_text(&format!("{source}.sha256"))? } else { fs::read_to_string(format!("{source}.sha256")).ok()? };
    let hash = text.split_whitespace().next()?.to_lowercase();
    (hash.len() == 64).then_some(hash)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Downloads `url` to `target` and returns the SHA-256 of what arrived.
fn download(app: &AppHandle, step: &'static str, what: &str, url: &str, target: &Path, cancel: &AtomicBool) -> Result<String, String> {
    let mut response = agent().get(url).call().map_err(|e| match e {
        ureq::Error::StatusCode(404) => format!("{what} is not published yet ({url})."),
        other => format!("Download failed: {other}"),
    })?;
    let total = response.body().content_length().unwrap_or(0);
    let mut reader = response.body_mut().with_config().limit(u64::MAX).reader();
    let mut file = fs::File::create(target).map_err(|e| format!("Cannot write {}: {e}", target.display()))?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 1 << 18];
    let (mut done, started, mut last) = (0u64, Instant::now(), Instant::now());
    loop {
        cancelled(cancel)?;
        let n = reader.read(&mut buffer).map_err(|e| format!("Download interrupted: {e}"))?;
        if n == 0 { break; }
        file.write_all(&buffer[..n]).map_err(|e| format!("Cannot write {}: {e}", target.display()))?;
        hasher.update(&buffer[..n]);
        done += n as u64;
        if last.elapsed().as_millis() >= 200 {
            last = Instant::now();
            let rate = (done as f64 / started.elapsed().as_secs_f64().max(0.001)) as u64;
            emit(app, Progress { step, phase: "download", done, total, rate });
        }
    }
    if total > 0 && done != total { return Err("The download stopped before the end. Try again.".into()); }
    emit(app, Progress { step, phase: "download", done, total: total.max(done), rate: 0 });
    Ok(hex(&hasher.finalize()))
}

fn hash_file(path: &Path, cancel: &AtomicBool) -> Result<String, String> {
    let mut file = fs::File::open(path).map_err(|e| format!("Cannot read {}: {e}", path.display()))?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 1 << 20];
    loop {
        cancelled(cancel)?;
        let n = file.read(&mut buffer).map_err(|e| e.to_string())?;
        if n == 0 { break; }
        hasher.update(&buffer[..n]);
    }
    Ok(hex(&hasher.finalize()))
}

fn unpack_7z(app: &AppHandle, archive: &Path, dest: &Path, cancel: &AtomicBool) -> Result<(), String> {
    let file = fs::File::open(archive).map_err(|e| format!("Cannot open {}: {e}", archive.display()))?;
    let mut reader = sevenz_rust2::ArchiveReader::new(file, sevenz_rust2::Password::empty())
        .map_err(|e| format!("Not a usable archive: {e}"))?;
    reader.set_thread_count(1);
    let total: u64 = reader.archive().files.iter().map(|entry| entry.size()).sum();
    let (mut done, mut last) = (0u64, Instant::now());
    emit(app, Progress { step: "bundle", phase: "unpack", done, total, rate: 0 });
    reader.for_each_entries(|entry, stream| {
        if cancel.load(Ordering::Relaxed) { return Err(sevenz_rust2::Error::Other("Cancelled.".into())); }
        let path = dest.join(entry.name());
        let kept = sevenz_rust2::default_entry_extract_fn(entry, stream, &path)?;
        done += entry.size();
        if last.elapsed().as_millis() >= 200 { last = Instant::now(); emit(app, Progress { step: "bundle", phase: "unpack", done, total, rate: 0 }); }
        Ok(kept)
    }).map_err(|e| if e.to_string().contains("Cancelled") { "Cancelled.".to_string() } else { format!("Unpacking failed: {e}") })?;
    emit(app, Progress { step: "bundle", phase: "unpack", done: total, total, rate: 0 });
    Ok(())
}

fn unpack_zip(app: &AppHandle, archive: &Path, dest: &Path, cancel: &AtomicBool) -> Result<(), String> {
    let bad = |e: zip::result::ZipError| format!("Unpacking yt-dlp failed: {e}");
    let file = fs::File::open(archive).map_err(|e| format!("Cannot open {}: {e}", archive.display()))?;
    let mut zip = zip::ZipArchive::new(file).map_err(bad)?;
    let total: u64 = (0..zip.len()).filter_map(|i| zip.by_index(i).ok().map(|entry| entry.size())).sum();
    let (mut done, mut last) = (0u64, Instant::now());
    for index in 0..zip.len() {
        cancelled(cancel)?;
        let mut entry = zip.by_index(index).map_err(bad)?;
        // Entries that would land outside the folder are skipped.
        let Some(relative) = entry.enclosed_name() else { continue };
        let path = dest.join(relative);
        if entry.is_dir() {
            fs::create_dir_all(&path).map_err(|e| format!("Cannot write {}: {e}", path.display()))?;
            continue;
        }
        if let Some(parent) = path.parent() { fs::create_dir_all(parent).map_err(|e| format!("Cannot write {}: {e}", parent.display()))?; }
        let mut out = fs::File::create(&path).map_err(|e| format!("Cannot write {}: {e}", path.display()))?;
        done += std::io::copy(&mut entry, &mut out).map_err(|e| format!("Unpacking yt-dlp failed: {e}"))?;
        if last.elapsed().as_millis() >= 200 { last = Instant::now(); emit(app, Progress { step: "ytdlp", phase: "unpack", done, total, rate: 0 }); }
    }
    emit(app, Progress { step: "ytdlp", phase: "unpack", done: total, total, rate: 0 });
    Ok(())
}

/// The tag of yt-dlp's latest release. The release page redirects to it, which costs one small
/// request and does not count against GitHub's API limits.
pub fn latest_ytdlp() -> Result<String, String> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .user_agent(concat!("ut-downloader/", env!("CARGO_PKG_VERSION")))
        .max_redirects(0).max_redirects_will_error(false).http_status_as_error(false)
        .timeout_global(Some(Duration::from_secs(20)))
        .build().new_agent();
    let response = agent.get(format!("{YTDLP_RELEASES}/latest")).call().map_err(|e| format!("Could not reach GitHub: {e}"))?;
    let location = response.headers().get("location").and_then(|value| value.to_str().ok()).unwrap_or_default();
    let tag = location.rsplit('/').next().unwrap_or_default();
    let plain = !tag.is_empty() && tag.len() <= 40 && tag.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_');
    if plain && location.contains("/releases/tag/") { Ok(tag.to_string()) } else { Err("Could not find the latest yt-dlp release.".into()) }
}

/// Downloads one yt-dlp release, checks it against the release's own checksums and unpacks it
/// into `dest`. `scratch` holds the zip while it is being downloaded.
fn fetch_ytdlp(app: &AppHandle, tag: &str, dest: &Path, scratch: &Path, cancel: &AtomicBool) -> Result<(), String> {
    let base = format!("{YTDLP_RELEASES}/download/{tag}/");
    let sums = get_text(&format!("{base}SHA2-256SUMS")).ok_or("The checksums for yt-dlp are not published; cannot verify the download.")?;
    let expected = sums.lines()
        .filter_map(|line| { let mut parts = line.split_whitespace(); Some((parts.next()?, parts.next()?)) })
        .find(|(_, name)| name.trim_start_matches('*') == YTDLP_ZIP)
        .map(|(hash, _)| hash.to_lowercase())
        .ok_or("The checksums for yt-dlp do not list the Windows build.")?;
    let zip = scratch.join(format!("{YTDLP_ZIP}.part"));
    let actual = download(app, "ytdlp", "yt-dlp", &format!("{base}{YTDLP_ZIP}"), &zip, cancel).inspect_err(|_| { let _ = fs::remove_file(&zip); })?;
    if actual != expected {
        let _ = fs::remove_file(&zip);
        return Err("The yt-dlp download is damaged (its checksum does not match). Try again.".into());
    }
    let _ = fs::remove_dir_all(dest);
    let result = unpack_zip(app, &zip, dest, cancel);
    let _ = fs::remove_file(&zip);
    result.inspect_err(|_| { let _ = fs::remove_dir_all(dest); })?;
    if !dest.join("yt-dlp.exe").is_file() { return Err("The yt-dlp archive does not contain yt-dlp.exe.".into()); }
    Ok(())
}

/// Downloads (or takes a nearby archive), verifies and unpacks all three tools.
pub fn install(app: &AppHandle, cancel: Arc<AtomicBool>) -> Result<Manifest, String> {
    let dir = tools_dir(app).ok_or("Cannot tell where the app keeps its data.")?;
    let parent = dir.parent().ok_or("Cannot tell where the app keeps its data.")?.to_path_buf();
    fs::create_dir_all(&parent).map_err(|e| format!("Cannot write to {}: {e}", parent.display()))?;
    let staging = parent.join("tools.new");
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging).map_err(|e| format!("Cannot write to {}: {e}", staging.display()))?;

    // ffmpeg and QuickJS
    let local = if std::env::var_os("UT_DOWNLOADER_TOOLS_BASE").is_some() { None } else { nearby() };
    let (archive, downloaded, expected, actual) = match local {
        Some(path) => {
            let expected = expected_hash(&path.to_string_lossy());
            emit(app, Progress { step: "bundle", phase: "verify", done: 0, total: 0, rate: 0 });
            let actual = hash_file(&path, &cancel)?;
            (path, false, expected, actual)
        }
        None => {
            let url = format!("{}{}", base_url(), bundle_name());
            let expected = expected_hash(&url).ok_or("The checksum for the tools is not published; cannot verify the download.")?;
            let target = parent.join(format!("{}.part", bundle_name()));
            let actual = download(app, "bundle", "The tools archive", &url, &target, &cancel).inspect_err(|_| { let _ = fs::remove_file(&target); })?;
            (target, true, Some(expected), actual)
        }
    };
    if expected.is_some_and(|expected| expected != actual) {
        if downloaded { let _ = fs::remove_file(&archive); }
        let _ = fs::remove_dir_all(&staging);
        return Err("The tools archive is damaged (its checksum does not match). Try again.".into());
    }
    let result = unpack_7z(app, &archive, &staging, &cancel);
    if downloaded { let _ = fs::remove_file(&archive); }
    result.inspect_err(|_| { let _ = fs::remove_dir_all(&staging); })?;
    if !staging.join("ffmpeg.exe").is_file() || !staging.join("qjs.exe").is_file() {
        let _ = fs::remove_dir_all(&staging);
        return Err("The tools archive does not contain ffmpeg.exe and qjs.exe.".into());
    }

    // yt-dlp, from its own release
    let fetched = latest_ytdlp().and_then(|tag| fetch_ytdlp(app, &tag, &staging.join("yt-dlp"), &parent, &cancel).map(|_| tag));
    let tag = fetched.inspect_err(|_| { let _ = fs::remove_dir_all(&staging); })?;

    let manifest = Manifest { bundle: TOOLS_VERSION.into(), ytdlp: tag };
    write_manifest(&staging, &manifest)?;
    let _ = fs::remove_dir_all(&dir);
    fs::rename(&staging, &dir).map_err(|e| format!("Cannot move the tools into place: {e}"))?;
    Ok(manifest)
}

static UPDATING: AtomicBool = AtomicBool::new(false);

/// Replaces yt-dlp when its latest release is newer than the installed one. Returns the new
/// version, or `None` when it is already current. `gate` is held for writing while the folders
/// are swapped, so no search or download is using yt-dlp at that moment.
pub fn update_ytdlp(app: &AppHandle, gate: &RwLock<()>) -> Result<Option<String>, String> {
    let dir = tools_dir(app).ok_or("Cannot tell where the app keeps its data.")?;
    let mut current = manifest(&dir).ok_or("The download tools are not installed.")?;
    let tag = latest_ytdlp()?;
    if tag == current.ytdlp { return Ok(None); }
    if UPDATING.swap(true, Ordering::SeqCst) { return Err("yt-dlp is already being updated.".into()); }
    let result = (|| {
        let never = AtomicBool::new(false);
        let staging = dir.join("yt-dlp.new");
        fetch_ytdlp(app, &tag, &staging, &dir, &never)?;
        let (live, old) = (dir.join("yt-dlp"), dir.join("yt-dlp.old"));
        // Waiting for the gate the plain way would queue this writer ahead of every new reader: a
        // search typed while a long download runs would then hang until the download ends. So the
        // gate is tried, not waited for, and the swap happens in the first idle moment.
        let _guard = loop {
            match gate.try_write() {
                Ok(guard) => break guard,
                Err(std::sync::TryLockError::Poisoned(e)) => break e.into_inner(),
                Err(std::sync::TryLockError::WouldBlock) => std::thread::sleep(Duration::from_millis(300)),
            }
        };
        let _ = fs::remove_dir_all(&old);
        if live.exists() { fs::rename(&live, &old).map_err(|e| format!("Cannot replace yt-dlp: {e}"))?; }
        if let Err(e) = fs::rename(&staging, &live) {
            let _ = fs::rename(&old, &live);
            return Err(format!("Cannot replace yt-dlp: {e}"));
        }
        let _ = fs::remove_dir_all(&old);
        current.ytdlp = tag.clone();
        write_manifest(&dir, &current)?;
        Ok(Some(tag.clone()))
    })();
    UPDATING.store(false, Ordering::SeqCst);
    result
}

pub fn log(app: &AppHandle, line: &str) {
    if let Some(dir) = config_dir(app) {
        let _ = fs::create_dir_all(&dir);
        if let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(dir.join("app.log")) {
            let _ = writeln!(file, "{line}");
        }
    }
}
