// All access to the desktop shell lives here: the page itself never touches the network or the disk.
// Each method is one command in src-tauri/src/lib.rs.
const T = window.__TAURI__;
const invoke = (command, args) => {
  if (!T) return Promise.reject(new Error('This page runs inside the UT Downloader window.'));
  return T.core.invoke(command, args);
};

/** The text of an error from the shell, which arrives as a plain string. */
export const errorText = error => String(error?.message ?? error ?? '');

export class API {
  info() { return invoke('app_info'); }
  preferences() { return invoke('get_preferences'); }
  savePreferences(values) { return invoke('set_preferences', {values}).catch(() => {}); }
  chooseFolder(current) { return invoke('choose_folder', {current: current || null}); }
  openFolder(path) { return invoke('open_folder', {path}); }
  openVideo(id) { return invoke('open_video', {id}); }
  openReleasePage() { return invoke('open_release_page'); }
  openDonate() { return invoke('open_donate'); }

  // YouTube
  search(query, from, to) { return invoke('search', {query, from, to}); }
  suggest(query) { return invoke('suggest', {query}).catch(() => []); }
  videoInfo(url) { return invoke('video_info', {url}); }
  /** Fetches a video's sound and returns an address the page can play. */
  async preview(id) { return T.core.convertFileSrc(await invoke('preview', {id})); }

  // The queue: `onDownload` hears about every item of the batch `startDownload` begins.
  startDownload(items, options) { return invoke('start_download', {items, options}); }
  cancelDownload() { return invoke('cancel_download'); }
  onDownload(listener) { return T?.event.listen('download', event => listener(event.payload)); }

  // The tools: yt-dlp is replaced by the shell when a newer one is out.
  updateTools() { return invoke('update_tools'); }
  onToolsUpdated(listener) { return T?.event.listen('tools-updated', event => listener(event.payload)); }

  // New versions of the app
  pendingUpdate() { return invoke('pending_update'); }
  onUpdate(listener) { return T?.event.listen('update-available', event => listener(event.payload)); }
  installUpdate() { return invoke('install_update'); }
}
