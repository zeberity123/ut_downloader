// First start: fetch yt-dlp, ffmpeg and QuickJS. The Rust side (src-tauri/src/tools.rs) does the
// work and reports progress; this page shows it. When it is done the shell opens the app.
import {toaster} from './ui.js';
import {setLanguage, storedChoice, t, tm} from './i18n.js';

setLanguage(storedChoice());

const $ = id => document.getElementById(id);
const T = window.__TAURI__;
const invoke = (command, args) => T.core.invoke(command, args);
const mb = bytes => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : `${Math.round(bytes / 1e6)} MB`;

let errorToast, status, busy = false;

function setState(state) { $('dl').dataset.state = state; }
function setProgress(fraction, text) {
  $('dl-button').style.setProperty('--p', Math.max(0, Math.min(1, fraction)).toFixed(4));
  $('dl-pct').textContent = `${Math.round(fraction * 100)}%`;
  $('dl-eta').textContent = text;
}

// How much of the bar each part takes: the two downloads are nearly all of the time.
function spans() {
  const parts = [['bundle', 'download', status?.nearby ? 0 : 46], ['bundle', 'verify', 2], ['bundle', 'unpack', 8], ['ytdlp', 'download', 36], ['ytdlp', 'unpack', 8]];
  const sum = parts.reduce((total, part) => total + part[2], 0);
  let from = 0;
  return new Map(parts.map(([step, phase, weight]) => { const span = [from / sum, weight / sum]; from += weight; return [`${step}.${phase}`, span]; }));
}

async function install() {
  if (busy) { await invoke('cancel_tools_install'); return; }
  busy = true;
  setState('run');
  setProgress(0, t('Starting…'));
  $('dl-live').textContent = t('Download started');
  $('status-dot').classList.add('busy');
  try {
    await invoke('install_tools');
    setProgress(1, '');
    setState('fold');
    $('dl-live').textContent = t('The tools are installed');
    $('status').textContent = t('Opening UT Downloader…');
    setTimeout(() => setState('done'), 650);
    // The shell now brings this window to the app.
  } catch (error) {
    busy = false;
    setState('idle');
    setProgress(0, '');
    const message = String(error?.message ?? error);
    if (!/^Cancelled/.test(message)) errorToast.show(tm(message));
    $('status').textContent = t('Nothing is installed yet.');
  } finally {
    $('status-dot').classList.remove('busy');
  }
}

(async () => {
  errorToast = toaster($('error'), $('error-text'), $('dismiss-error'), {life: 0});
  status = await invoke('tools_status');
  $('folder').textContent = status.folder;
  $('dl-size').textContent = mb(status.downloadBytes);
  if (status.installed) {
    $('setup-title').textContent = t('Update the download tools');
    $('setup-lead').textContent = t('This version of UT Downloader needs newer tools than the ones installed. They are downloaded once more.');
    $('dl-label').textContent = t('Download and update');
  }
  if (status.nearby) {
    $('nearby-note').hidden = false;
    $('nearby-note').textContent = t('ffmpeg and QuickJS are taken from {file}; only yt-dlp is downloaded.', {file: status.nearby.split(/[\\/]/).pop()});
  }
  const span = spans();
  const NAMES = {bundle: 'ffmpeg', ytdlp: 'yt-dlp'};
  $('dl-button').addEventListener('click', install);
  await T.event.listen('tools-progress', ({payload}) => {
    const {step, phase, done, total, rate} = payload;
    const [from, width] = span.get(`${step}.${phase}`) ?? [0, 0];
    const fraction = from + width * (total ? done / total : 0);
    const name = NAMES[step] ?? step;
    if (phase === 'download') {
      const left = rate && total ? Math.max(0, Math.round((total - done) / rate)) : 0;
      setProgress(fraction, t('{name} · {done} of {total}', {name, done: mb(done), total: mb(total)}) + (left > 5 ? t(' · {s} s left', {s: left}) : ''));
      $('status').textContent = t('Downloading {name}…', {name});
    } else if (phase === 'verify') {
      setProgress(fraction, t('Checking the file…'));
    } else {
      setProgress(fraction, t('Unpacking {name}…', {name}));
      $('status').textContent = t('Unpacking {name}…', {name});
    }
  });
})().catch(error => { $('status').textContent = t('Could not start: {error}', {error: error?.message ?? error}); });
