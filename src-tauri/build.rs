// The pages may call only these commands (see capabilities/default.json).
const COMMANDS: &[&str] = &[
    "app_info", "get_preferences", "set_preferences", "choose_folder", "open_folder", "open_video",
    "open_release_page", "open_donate",
    "tools_status", "install_tools", "cancel_tools_install", "update_tools",
    "search", "suggest", "video_info", "preview", "start_download", "cancel_download",
    "check_update", "pending_update", "install_update",
];

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run tauri-build");
}
