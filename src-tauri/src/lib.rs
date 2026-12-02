//! UT Downloader: a Tauri window that searches YouTube, previews the sound and saves videos as
//! MP4 or MP3.
//!
//! The page in `web/` is the whole interface. This shell does what a page cannot: it runs yt-dlp
//! and ffmpeg (`ytdlp.rs`, `download.rs`), fetches those tools on first start and keeps yt-dlp
//! current (`tools.rs`), opens the folder dialog, keeps the preferences file, and installs new
//! versions of the app from the GitHub release.

mod download;
mod tools;
mod ytdlp;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::UpdaterExt;

const RELEASES_URL: &str = "https://github.com/zeberity123/ut_downloader/releases/latest";
/// The Ko-fi page. While this is empty the Support button stays hidden; put the link here
/// (for example `https://ko-fi.com/yourname`) and it appears in the header.
const DONATE_URL: &str = "https://ko-fi.com/daru39";
const TOOLS_MISSING: &str = "The download tools are missing. Start UT Downloader again to set them up.";

/// What the shell keeps while it runs.
struct Shell {
    /// A newer version found on the release page, until it is installed.
    update: Mutex<Option<tauri_plugin_updater::Update>>,
    /// The first-start installation of the tools, while it runs.
    installing: Mutex<Option<Arc<AtomicBool>>>,
    /// Held for reading by everything that runs yt-dlp, and for writing while yt-dlp is replaced.
    gate: Arc<RwLock<()>>,
    /// The cancel switches of the search, the preview and the download batch that are running.
    search: Mutex<Option<Arc<AtomicBool>>>,
    preview: Mutex<Option<Arc<AtomicBool>>>,
    job: Mutex<Option<Arc<AtomicBool>>>,
}

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

/// Takes the place of whatever ran before in `slot`, and stops it.
fn replace(slot: &Mutex<Option<Arc<AtomicBool>>>) -> Arc<AtomicBool> {
    let cancel = Arc::new(AtomicBool::new(false));
    if let Some(previous) = lock(slot).replace(cancel.clone()) { previous.store(true, Ordering::Relaxed); }
    cancel
}

fn portable() -> bool {
    std::env::current_exe().ok().and_then(|exe| exe.parent().map(|dir| !dir.join("uninstall.exe").is_file())).unwrap_or(true)
}

/// The donation link, when one is set and it is a Ko-fi page. A debug build also takes
/// `UT_DOWNLOADER_DONATE_URL`, to see the button before the link exists.
fn donate_url() -> Option<String> {
    let url = if cfg!(debug_assertions) { std::env::var("UT_DOWNLOADER_DONATE_URL").unwrap_or_else(|_| DONATE_URL.into()) } else { DONATE_URL.to_string() };
    url.starts_with("https://ko-fi.com/").then_some(url)
}

// ---------------------------------------------------------------- updates from the GitHub release
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct UpdateInfo {
    version: String,
    current: String,
    notes: Option<String>,
    /// Running without the installer: the app cannot replace itself, only point at the download.
    portable: bool,
}

/// Asks the release page for a newer version. `UT_DOWNLOADER_UPDATE_URL` points a test at another page.
async fn find_update(app: &AppHandle) -> Result<Option<UpdateInfo>, String> {
    let mut builder = app.updater_builder();
    if let Ok(url) = std::env::var("UT_DOWNLOADER_UPDATE_URL") {
        builder = builder.endpoints(vec![url.parse().map_err(|e| format!("{e}"))?]).map_err(|e| e.to_string())?;
    }
    let updater = builder.build().map_err(|e| e.to_string())?;
    match updater.check().await {
        Ok(Some(update)) => {
            let info = UpdateInfo { version: update.version.clone(), current: update.current_version.clone(),
                                    notes: update.body.clone(), portable: portable() };
            *lock(&app.state::<Shell>().update) = Some(update);
            Ok(Some(info))
        }
        Ok(None) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
async fn check_update(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    find_update(&app).await
}

/// The update found at start, for a page that loaded after the check ran.
#[tauri::command]
fn pending_update(shell: State<Shell>) -> Option<UpdateInfo> {
    lock(&shell.update).as_ref().map(|update| UpdateInfo {
        version: update.version.clone(), current: update.current_version.clone(),
        notes: update.body.clone(), portable: portable(),
    })
}

/// Downloads the signed installer and runs it; the installer closes this app and starts the new one.
#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    let update = lock(&app.state::<Shell>().update).clone().ok_or("No update is waiting.")?;
    if portable() { return Err("This copy runs without the installer; download the new version from the release page.".into()); }
    if lock(&app.state::<Shell>().job).is_some() { return Err("Wait until the downloads are finished, then install the update.".into()); }
    update.download_and_install(|_, _| {}, || {}).await.map_err(|e| format!("The update could not be installed: {e}"))?;
    ytdlp::kill_all();
    app.restart();
}

fn sleep_then(duration: Duration, task: impl FnOnce() + Send + 'static) {
    std::thread::spawn(move || { std::thread::sleep(duration); task(); });
}

/// A little after the window is up, look for a newer version of the app and tell the page.
fn check_for_update_later(app: AppHandle) {
    sleep_then(Duration::from_secs(4), move || {
        tauri::async_runtime::spawn(async move {
            match find_update(&app).await {
                Ok(Some(info)) => { let _ = app.emit("update-available", info); }
                Ok(None) => {}
                Err(e) => tools::log(&app, &format!("update check: {e}")),
            }
        });
    });
}

/// And for a newer yt-dlp, which is replaced without asking: it is what keeps YouTube working.
fn update_ytdlp_later(app: AppHandle) {
    sleep_then(Duration::from_secs(2), move || {
        let gate = app.state::<Shell>().gate.clone();
        match tools::update_ytdlp(&app, &gate) {
            Ok(Some(version)) => { let _ = app.emit("tools-updated", ToolsVersion { ytdlp: version, updated: true }); }
            Ok(None) => {}
            Err(e) => tools::log(&app, &format!("yt-dlp update: {e}")),
        }
    });
}

// ---------------------------------------------------------------- preferences
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase", default)]
struct Preferences {
    output: String,
    mode: String,
    resolution: String,
    prefix: String,
    theme: String,
    language: String,
    autoplay: bool,
    volume: f64,
}

impl Default for Preferences {
    fn default() -> Self {
        Self { output: String::new(), mode: String::new(), resolution: String::new(), prefix: String::new(),
               theme: String::new(), language: String::new(), autoplay: false, volume: 0.75 }
    }
}

const MODES: [&str; 3] = ["video", "audio", "video-only"];
const RESOLUTIONS: [&str; 9] = ["best", "2160", "1440", "1080", "720", "480", "360", "240", "lowest"];
const THEMES: [&str; 4] = ["light", "dark", "theme1", "theme2"];
const LANGUAGES: [&str; 4] = ["en", "ja", "ko", "zh"];

fn preferences_path(app: &AppHandle) -> Option<PathBuf> {
    tools::config_dir(app).map(|dir| dir.join("preferences.json"))
}

fn truncate(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

#[tauri::command]
fn get_preferences(app: AppHandle) -> Preferences {
    preferences_path(&app)
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

/// Saves the preferences the page sends, after checking every field.
#[tauri::command]
fn set_preferences(app: AppHandle, values: serde_json::Value) -> Result<(), String> {
    let string = |key: &str, max: usize| values.get(key).and_then(|v| v.as_str()).map(|s| truncate(s, max)).unwrap_or_default();
    let one_of = |key: &str, allowed: &[&str]| { let value = string(key, 12); if allowed.contains(&value.as_str()) { value } else { String::new() } };
    let next = Preferences {
        output: string("output", 1000),
        mode: one_of("mode", &MODES),
        resolution: one_of("resolution", &RESOLUTIONS),
        prefix: string("prefix", 80),
        theme: one_of("theme", &THEMES),
        language: one_of("language", &LANGUAGES),
        autoplay: values.get("autoplay").and_then(|v| v.as_bool()).unwrap_or(false),
        volume: values.get("volume").and_then(|v| v.as_f64()).filter(|v| v.is_finite()).unwrap_or(0.75).clamp(0.0, 1.0),
    };
    let path = preferences_path(&app).ok_or("no settings folder")?;
    if let Some(dir) = path.parent() { fs::create_dir_all(dir).map_err(|e| e.to_string())?; }
    let temporary = path.with_extension("json.tmp");
    fs::write(&temporary, serde_json::to_vec(&next).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    fs::rename(&temporary, &path).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------- the app, folders and links
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: String,
    /// The Windows Downloads folder, where files go until another folder is chosen.
    default_output: String,
    donate_url: Option<String>,
    ytdlp: Option<String>,
}

#[tauri::command]
fn app_info(app: AppHandle) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        default_output: app.path().download_dir().map(|dir| dir.to_string_lossy().into_owned()).unwrap_or_default(),
        donate_url: donate_url(),
        ytdlp: tools::tools_dir(&app).and_then(|dir| tools::manifest(&dir)).map(|manifest| manifest.ytdlp),
    }
}

#[tauri::command]
async fn choose_folder(app: AppHandle, current: Option<String>) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut dialog = app.dialog().file();
        if let Some(dir) = current.filter(|dir| Path::new(dir).is_dir()) { dialog = dialog.set_directory(dir); }
        dialog.blocking_pick_folder()
            .and_then(|folder| folder.into_path().ok())
            .map(|path| path.to_string_lossy().into_owned())
    }).await.unwrap_or_default()
}

/// Shows a folder in Explorer.
#[tauri::command]
fn open_folder(app: AppHandle, path: String) -> Result<(), String> {
    let path = path.trim();
    if !Path::new(path).is_dir() { return Err(format!("The folder does not exist: {path}")); }
    app.opener().open_path(path, None::<&str>).map_err(|e| e.to_string())
}

/// Opens a video on YouTube (or its post on X) in the browser. Only a video id is taken, never a whole link.
#[tauri::command]
fn open_video(app: AppHandle, id: String) -> Result<(), String> {
    let url = ytdlp::page_url(&id).ok_or("This is not a video the app can open.")?;
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_release_page(app: AppHandle) -> Result<(), String> {
    app.opener().open_url(RELEASES_URL, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_donate(app: AppHandle) -> Result<(), String> {
    let url = donate_url().ok_or("There is no donation page yet.")?;
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------- the tools on first start, and yt-dlp updates
#[derive(Serialize, Clone)]
struct ToolsVersion { ytdlp: String, updated: bool }

#[tauri::command]
fn tools_status(app: AppHandle) -> tools::Status {
    tools::status(&app)
}

#[tauri::command]
fn cancel_tools_install(shell: State<Shell>) {
    if let Some(flag) = lock(&shell.installing).as_ref() { flag.store(true, Ordering::Relaxed); }
}

/// Installs the tools, then takes the window to the app.
#[tauri::command]
async fn install_tools(app: AppHandle) -> Result<(), String> {
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let shell = app.state::<Shell>();
        let mut installing = lock(&shell.installing);
        if installing.is_some() { return Err("An installation is already running.".into()); }
        *installing = Some(cancel.clone());
    }
    let handle = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || tools::install(&handle, cancel)).await.map_err(|e| e.to_string());
    *lock(&app.state::<Shell>().installing) = None;
    match result.and_then(|inner| inner) {
        Ok(manifest) => {
            tools::log(&app, &format!("installed tools {} with yt-dlp {}", manifest.bundle, manifest.ytdlp));
            // The page shows that it is done for a moment, then the app opens.
            let handle = app.clone();
            sleep_then(Duration::from_millis(1100), move || {
                if let Some(window) = handle.get_webview_window("main") { let _ = window.navigate(app_page("index.html")); }
            });
            Ok(())
        }
        Err(detail) => { tools::log(&app, &format!("tools install failed: {detail}")); Err(detail) }
    }
}

/// Looks for a newer yt-dlp now (the header chip). Returns the version in use afterwards.
#[tauri::command]
async fn update_tools(app: AppHandle) -> Result<ToolsVersion, String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let gate = handle.state::<Shell>().gate.clone();
        let updated = tools::update_ytdlp(&handle, &gate)?;
        let current = tools::tools_dir(&handle).and_then(|dir| tools::manifest(&dir)).map(|manifest| manifest.ytdlp).unwrap_or_default();
        Ok(ToolsVersion { ytdlp: updated.clone().unwrap_or(current), updated: updated.is_some() })
    }).await.map_err(|e| e.to_string())?
}

// ---------------------------------------------------------------- search, links, preview
/// Runs something that uses yt-dlp, off the main thread and with the tools gate held.
async fn with_tools<T: Send + 'static>(app: &AppHandle, work: impl FnOnce(tools::Tools) -> Result<T, String> + Send + 'static) -> Result<T, String> {
    let tools = tools::locate(app).ok_or(TOOLS_MISSING)?;
    let gate = app.state::<Shell>().gate.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = gate.read().unwrap_or_else(|e| e.into_inner());
        work(tools)
    }).await.map_err(|e| e.to_string())?
}

/// Results `from..=to` of a search, counted from 1. A new search stops the one before it.
#[tauri::command]
async fn search(app: AppHandle, query: String, from: u32, to: u32) -> Result<Vec<ytdlp::Video>, String> {
    let query = truncate(query.trim(), 200);
    if query.is_empty() || from == 0 || to < from || to > 500 { return Err("Type something to search for.".into()); }
    let cancel = replace(&app.state::<Shell>().search);
    with_tools(&app, move |tools| ytdlp::search(&tools, &query, from, to, &cancel)).await
}

#[tauri::command]
async fn suggest(query: String) -> Vec<String> {
    let query = truncate(query.trim(), 200);
    if query.is_empty() { return vec![]; }
    tauri::async_runtime::spawn_blocking(move || ytdlp::suggest(&query)).await.unwrap_or_default()
}

/// The video behind a pasted link, the videos of a playlist link, or those of a post on X or Instagram.
#[tauri::command]
async fn video_info(app: AppHandle, url: String) -> Result<Vec<ytdlp::Video>, String> {
    if !ytdlp::is_supported_url(&url) { return Err("Paste a YouTube, X or Instagram link.".into()); }
    let cancel = Arc::new(AtomicBool::new(false));
    with_tools(&app, move |tools| ytdlp::info(&tools, &url, &cancel)).await
}

fn preview_dir(app: &AppHandle) -> Option<PathBuf> {
    tools::data_dir(app).map(|dir| dir.join("preview"))
}

/// The sound of a video as a file the page can play. Asking for another one stops this download.
#[tauri::command]
async fn preview(app: AppHandle, id: String) -> Result<String, String> {
    if !ytdlp::is_known_id(&id) { return Err("This is not a video the app can open.".into()); }
    let dir = preview_dir(&app).ok_or("Cannot tell where the app keeps its data.")?;
    let cancel = replace(&app.state::<Shell>().preview);
    with_tools(&app, move |tools| ytdlp::preview(&tools, &dir, &id, &cancel)).await.map(|path| path.to_string_lossy().into_owned())
}

// ---------------------------------------------------------------- the download queue
/// Starts downloading the given items in order; the page hears about each through `download` events.
#[tauri::command]
fn start_download(app: AppHandle, items: Vec<download::Item>, options: download::Options) -> Result<(), String> {
    options.check()?;
    if items.is_empty() { return Err("Add a video first.".into()); }
    let tools = tools::locate(&app).ok_or(TOOLS_MISSING)?;
    let dest = PathBuf::from(options.dest.trim());
    fs::create_dir_all(&dest).map_err(|e| format!("Cannot write to {}: {e}", dest.display()))?;
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let shell = app.state::<Shell>();
        let mut job = lock(&shell.job);
        if job.is_some() { return Err("A download is already running.".into()); }
        *job = Some(cancel.clone());
    }
    std::thread::spawn(move || {
        let gate = app.state::<Shell>().gate.clone();
        let summary = {
            let _guard = gate.read().unwrap_or_else(|e| e.into_inner());
            download::run_batch(&app, &tools, &items, &options, &cancel)
        };
        *lock(&app.state::<Shell>().job) = None;
        download::finished(&app, summary, cancel.load(Ordering::Relaxed));
    });
    Ok(())
}

#[tauri::command]
fn cancel_download(shell: State<Shell>) {
    if let Some(flag) = lock(&shell.job).as_ref() { flag.store(true, Ordering::Relaxed); }
}

// ---------------------------------------------------------------- the window
/// One of the app's own pages (`web/`), bundled in the executable.
fn app_page(name: &str) -> tauri::Url {
    let base = if cfg!(windows) { "http://tauri.localhost/" } else { "tauri://localhost/" };
    format!("{base}{name}").parse().expect("app page url")
}

fn open_window(app: &AppHandle, url: WebviewUrl) -> tauri::Result<()> {
    let theme = get_preferences(app.clone()).theme;
    let background = match theme.as_str() {
        "light" => tauri::window::Color(0xF4, 0xF2, 0xEE, 255),
        "theme1" => tauri::window::Color(0x0B, 0x14, 0x13, 255),
        "theme2" => tauri::window::Color(0xDC, 0xF2, 0xEF, 255),
        _ => tauri::window::Color(0x0B, 0x0C, 0x10, 255),
    };
    WebviewWindowBuilder::new(app, "main", url)
        .title("UT Downloader")
        .inner_size(1320.0, 860.0)
        .min_inner_size(900.0, 600.0)
        .background_color(background)
        .visible(false)
        .on_navigation(|url| {
            // Only the app's own pages; nothing from the internet is ever shown in the window.
            let text = url.as_str();
            text.starts_with("tauri://") || text.starts_with("http://tauri.localhost")
        })
        .on_page_load(|window, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Finished { let _ = window.show(); }
        })
        .build()?;
    Ok(())
}

fn fail(app: &AppHandle, detail: &str) {
    use tauri_plugin_dialog::{MessageDialogButtons, MessageDialogKind};
    app.dialog().message(detail).title("UT Downloader").kind(MessageDialogKind::Error)
        .buttons(MessageDialogButtons::Ok).blocking_show();
    app.exit(1);
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .manage(Shell { update: Mutex::new(None), installing: Mutex::new(None), gate: Arc::new(RwLock::new(())),
                        search: Mutex::new(None), preview: Mutex::new(None), job: Mutex::new(None) })
        .invoke_handler(tauri::generate_handler![
            app_info, get_preferences, set_preferences, choose_folder, open_folder, open_video,
            open_release_page, open_donate,
            tools_status, install_tools, cancel_tools_install, update_tools,
            search, suggest, video_info, preview, start_download, cancel_download,
            check_update, pending_update, install_update
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            // The previews of the last run are gone; the page may play only what is in this folder.
            if let Some(dir) = preview_dir(&handle) {
                let _ = fs::remove_dir_all(&dir);
                let _ = fs::create_dir_all(&dir);
                let _ = handle.asset_protocol_scope().allow_directory(&dir, true);
            }
            let ready = tools::locate(&handle).is_some();
            let page = if ready { "index.html" } else { "setup.html" };
            if let Err(e) = open_window(&handle, WebviewUrl::App(page.into())) {
                let handle = handle.clone();
                std::thread::spawn(move || fail(&handle, &format!("Could not open the window: {e}")));
                return Ok(());
            }
            check_for_update_later(handle.clone());
            if ready { update_ytdlp_later(handle); }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building UT Downloader")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                // A download that is running is stopped and given a moment to remove its temporary files.
                let shell = app.state::<Shell>();
                if let Some(flag) = lock(&shell.job).as_ref() { flag.store(true, Ordering::Relaxed); }
                ytdlp::kill_all();
                for _ in 0..40 {
                    if lock(&shell.job).is_none() { break; }
                    std::thread::sleep(Duration::from_millis(100));
                }
                ytdlp::kill_all();
                if let Some(dir) = preview_dir(app) { let _ = fs::remove_dir_all(dir); }
            }
        });
}
