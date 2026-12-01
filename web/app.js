import {API, errorText} from './api.js';
import {playMorph, pressable, progressTrack, segmented, themeToggle, toaster} from './ui.js';
import {LANGUAGES, languageChoice, setLanguage, storedChoice, t, tm} from './i18n.js';

setLanguage(storedChoice());  // the saved language, before anything is drawn

const api = new API();
const $ = id => document.getElementById(id);
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
const pad = number => String(number).padStart(2, '0');
function clock(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3600), minutes = Math.floor(total % 3600 / 60);
  return hours ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
}
// X and Instagram posts bring their own picture; a YouTube one is found from the id.
const thumbnail = video => video.thumbnail || `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`;
const siteName = id => id.startsWith('x.') ? 'X' : id.startsWith('ig.') ? 'Instagram' : 'YouTube';
const wasCancelled = error => /^Cancelled/.test(errorText(error));

const PAGE = 20;           // results per request: what YouTube answers in one go
const CACHE_SIZE = 32;     // searches remembered while the app is open
const THEMES = ['light', 'dark', 'theme1', 'theme2'];
const svg = path => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const ICON = {
  check: '<svg viewBox="0 0 24 24"><path d="m5.5 12.5 4 4 9-9.5"/></svg>',
  play: svg('<path d="M8.5 6v12l10-6z"/>'),
  pause: svg('<path d="M8.5 6v12M15.5 6v12" fill="none" stroke-width="3"/>'),
  open: svg('<path d="M10 6H6.5A1.5 1.5 0 0 0 5 7.5v10A1.5 1.5 0 0 0 6.5 19h10a1.5 1.5 0 0 0 1.500-1.500V14M13.5 5H19v5.500M19 5l-8 8"/>'),
  add: svg('<path d="M12 5.5v13M5.5 12h13"/>'),
  added: svg('<path d="m5.5 12.5 4 4 9-9.5"/>'),
  spin: '<span class="play-spin" aria-hidden="true"></span>',
};

// ---------------------------------------------------------------- state
const search = {query: '', token: 0, loading: false, more: false, exhausted: false, asked: 0, done: false};
const results = [];            // the videos of the search on screen, in order
const rows = new Map();        // video id -> the parts of its row
const checked = new Set();     // ids ticked in the results
const cache = new Map();       // query -> {videos, asked, exhausted}
const queue = [];              // {id, title, author, duration, customName, status, progress, phase, error, note, cancelled}
const queueRows = new Map();   // video id -> the parts of its row in the rail
let batch = null;              // {total, finished, current} while downloads run
let linkBusy = false;          // a pasted link is being read
const suggest = {items: [], index: -1, token: 0, timer: 0};
const player = {id: null, title: '', duration: 0, loading: false, token: 0};
const audio = new Audio();
audio.preload = 'auto';
let seeking = false;           // the user is dragging the seek bar
let about = {version: '', defaultOutput: '', donateUrl: null, ytdlp: null};
let localError = '';
const controls = {};           // the segmented controls
let setPlaying = () => {};     // the play button's morph
let errorToast, noticeToast, statusProgress;
let showUpdate = () => {};   // draws the update notice again, in the language now in use

// ---------------------------------------------------------------- theme and preferences
function currentTheme() {
  const set = document.documentElement.dataset.theme;
  if (set) return set;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function applyTheme(theme) {
  if (THEMES.includes(theme)) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  try { if (theme) localStorage.setItem('ut-downloader-theme', theme); else localStorage.removeItem('ut-downloader-theme'); } catch {}
}

function savePreferences() {
  api.savePreferences({output: $('output').value.trim(), mode: controls.mode.value, resolution: $('resolution').value,
    prefix: $('prefix').value.trim(), theme: document.documentElement.dataset.theme || '', language: languageChoice(),
    autoplay: $('autoplay').getAttribute('aria-checked') === 'true', volume: Number($('volume').value)});
}

function showError(error) { localError = errorText(error); render(); }

// ---------------------------------------------------------------- search
function remember(query) {
  const key = query.toLowerCase();
  cache.delete(key);
  cache.set(key, {videos: [...results], asked: search.asked, exhausted: search.exhausted});
  while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
}

async function runSearch(text) {
  const query = (text ?? $('query').value).trim();
  hideSuggestions();
  if (!query) return;
  $('query').value = query;
  const token = ++search.token;
  localError = '';
  clearResults();
  Object.assign(search, {query, loading: true, more: false, exhausted: false, asked: 0, done: false});
  render();
  try {
    // A search made earlier comes back at once, with everything that was scrolled into view then.
    const hit = cache.get(query.toLowerCase());
    const videos = hit ? hit.videos : await api.search(query, 1, PAGE);
    if (token !== search.token) return;
    search.asked = hit ? hit.asked : PAGE;
    search.exhausted = hit ? hit.exhausted : videos.length < PAGE;
    appendResults(videos);
    remember(query);
  } catch (error) {
    if (token !== search.token) return;
    if (!wasCancelled(error)) localError = errorText(error);
  } finally {
    if (token === search.token) { search.loading = false; search.done = true; render(); queueMicrotask(maybeLoadMore); }
  }
}

async function loadMore() {
  if (search.loading || search.more || search.exhausted || !results.length) return;
  const token = search.token, from = search.asked + 1, to = search.asked + PAGE;
  search.more = true;
  renderSentinel();
  try {
    const videos = await api.search(search.query, from, to);
    if (token !== search.token) return;
    search.asked = to;
    const fresh = videos.filter(video => !rows.has(video.id));
    search.exhausted = videos.length < PAGE || !fresh.length;
    appendResults(fresh);
    remember(search.query);
  } catch (error) {
    if (token !== search.token) return;
    if (!wasCancelled(error)) search.exhausted = true;
  } finally {
    if (token === search.token) { search.more = false; render(); requestAnimationFrame(maybeLoadMore); }
  }
}

// More results are fetched when the end of the list comes into view, also when the first
// twenty do not fill the window.
function maybeLoadMore() {
  const list = $('results');
  if (list.hidden || !results.length) return;
  if (list.scrollHeight - list.scrollTop - list.clientHeight < 240) loadMore();
}

function clearResults() {
  results.length = 0;
  rows.clear();
  checked.clear();
  $('results').replaceChildren();
  $('results').scrollTop = 0;
}

function iconButton(className, label) {
  const button = el('button', `icon-button ${className}`);
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  return button;
}

function resultRow(video, index) {
  const row = el('div', 'result');
  row.dataset.id = video.id;
  row.style.animationDelay = `${Math.min(index, 12) * 22}ms`;
  // Checkbox, ported from Lucian UX/UI Prompt #433 (MIT)
  const check = el('button', 'check');
  check.type = 'button';
  check.setAttribute('role', 'checkbox');
  check.innerHTML = `<span class="box" aria-hidden="true">${ICON.check}</span>`;
  const shot = el('div', 'shot');
  const image = new Image();
  image.alt = '';
  image.loading = 'lazy';
  image.decoding = 'async';
  image.addEventListener('error', () => image.remove());
  image.src = thumbnail(video);
  shot.append(image);
  if (video.live) shot.append(el('span', 'dur live', t('LIVE')));
  else if (video.duration) shot.append(el('span', 'dur', clock(video.duration)));
  const text = el('div', 'result-text');
  text.append(el('b', 'result-title', video.title), el('small', '', video.author || '—'));
  text.title = video.title;
  const actions = el('div', 'result-actions');
  const preview = iconButton('preview', '');
  const open = iconButton('open', t(`Open on ${siteName(video.id)}`));
  open.innerHTML = ICON.open;
  const add = iconButton('add', '');
  actions.append(preview, open, add);
  row.append(check, shot, text, actions);

  // A click anywhere on the row ticks it, except on its buttons. The buttons keep their clicks to
  // themselves: a button redraws its icon when pressed, and the row could no longer tell where
  // the click came from.
  for (const part of [check, actions]) for (const type of ['click', 'dblclick']) part.addEventListener(type, event => event.stopPropagation());
  check.addEventListener('click', () => toggleChecked(video.id));
  row.addEventListener('click', () => toggleChecked(video.id));
  // A double click adds the video; its two clicks ticked and unticked the row on the way.
  row.addEventListener('dblclick', () => addToQueue([video]));
  preview.addEventListener('click', () => togglePreview(video));
  open.addEventListener('click', () => api.openVideo(video.id).catch(showError));
  add.addEventListener('click', () => addToQueue([video]));
  return {row, check, preview, add, video};
}

function appendResults(videos) {
  const list = $('results');
  $('sentinel')?.remove();
  videos.forEach((video, index) => {
    if (rows.has(video.id)) return;
    const parts = resultRow(video, index);
    results.push(video);
    rows.set(video.id, parts);
    list.append(parts.row);
  });
  const sentinel = el('div', 'sentinel');
  sentinel.id = 'sentinel';
  list.append(sentinel);
}

function toggleChecked(id) {
  if (rows.get(id)?.video.live) return;
  if (checked.has(id)) checked.delete(id); else checked.add(id);
  render();
}

function renderSentinel() {
  const sentinel = $('sentinel');
  if (!sentinel) return;
  const state = search.more ? 'more' : search.exhausted ? 'end' : 'idle';
  if (sentinel.dataset.state === state && sentinel.dataset.language === document.documentElement.lang) return;
  sentinel.dataset.state = state;
  sentinel.dataset.language = document.documentElement.lang;
  sentinel.replaceChildren();
  if (state === 'more') sentinel.append(el('span', 'spinner'), t('Loading more results…'));
  else sentinel.append(t(state === 'end' ? 'No more results' : 'Scroll down for more results'));
}

function renderResults() {
  const queued = new Set(queue.map(item => item.id));
  for (const {row, check, preview, add, video} of rows.values()) {
    const ticked = checked.has(video.id);
    row.classList.toggle('checked', ticked);
    check.setAttribute('aria-checked', String(ticked));
    check.setAttribute('aria-label', t('Select {title}', {title: video.title}));
    check.disabled = video.live;

    const current = player.id === video.id;
    row.classList.toggle('playing', current);
    const state = !current ? 'idle' : player.loading ? 'loading' : audio.paused ? 'paused' : 'playing';
    if (preview.dataset.state !== state) {
      preview.dataset.state = state;
      preview.innerHTML = state === 'loading' ? ICON.spin : state === 'playing' ? ICON.pause : ICON.play;
    }
    const previewLabel = t(video.live ? 'A live stream cannot be previewed' : state === 'playing' ? 'Pause' : 'Listen first');
    preview.title = previewLabel;
    preview.setAttribute('aria-label', previewLabel);
    preview.disabled = video.live;

    const inQueue = queued.has(video.id);
    if (add.dataset.queued !== String(inQueue)) {
      add.dataset.queued = String(inQueue);
      add.innerHTML = inQueue ? ICON.added : ICON.add;
    }
    const addLabel = t(video.live ? 'A live stream cannot be downloaded' : inQueue ? 'In the queue' : 'Add to the queue');
    add.title = addLabel;
    add.setAttribute('aria-label', addLabel);
    add.setAttribute('aria-pressed', String(inQueue));
    add.disabled = video.live;
  }
  renderSentinel();

  const any = results.length > 0;
  $('results').hidden = !any;
  $('results-head').hidden = !any;
  $('searching').hidden = !search.loading;
  $('empty').hidden = any || search.loading;
  const nothing = search.done && !search.loading && !any;
  $('empty-title').textContent = t(nothing ? 'Nothing found' : 'Search YouTube');
  $('empty-note').textContent = nothing
    ? t('YouTube has no results for “{query}”. Try other words.', {query: search.query})
    : t('Type what you are looking for, or paste a link in the panel on the right. Tick the results you want, or double-click one, and they go to the queue.');
  $('result-count').textContent = results.length;
  $('checked-count').textContent = checked.size ? t('{n} selected', {n: checked.size}) : '';
  $('add-checked').disabled = !checked.size;
  $('add-checked').textContent = checked.size ? t('Add {n} to the queue', {n: checked.size}) : t('Add to the queue');
  $('check-none').disabled = !checked.size;
  $('search').disabled = search.loading;
}

// ---------------------------------------------------------------- search suggestions
function hideSuggestions() {
  clearTimeout(suggest.timer);
  suggest.token += 1;
  suggest.items = [];
  suggest.index = -1;
  $('suggest').hidden = true;
  $('query').setAttribute('aria-expanded', 'false');
  $('query').removeAttribute('aria-activedescendant');
}

function showSuggestions(items) {
  suggest.items = items;
  suggest.index = -1;
  $('suggest').replaceChildren(...items.map((text, index) => {
    const option = el('li', '', text);
    option.id = `suggest-${index}`;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', 'false');
    // mousedown, so the field keeps the focus and the list is not closed before the click lands
    option.addEventListener('mousedown', event => { event.preventDefault(); runSearch(text); });
    return option;
  }));
  $('suggest').hidden = !items.length;
  $('query').setAttribute('aria-expanded', String(items.length > 0));
}

function moveSuggestion(step) {
  const count = suggest.items.length;
  if (!count) return;
  // One stop more than there are suggestions: none chosen, which searches for what was typed.
  suggest.index = (suggest.index + 1 + step + count + 1) % (count + 1) - 1;
  [...$('suggest').children].forEach((option, index) => {
    option.setAttribute('aria-selected', String(index === suggest.index));
    if (index === suggest.index) option.scrollIntoView({block: 'nearest'});
  });
  if (suggest.index >= 0) $('query').setAttribute('aria-activedescendant', `suggest-${suggest.index}`);
  else $('query').removeAttribute('aria-activedescendant');
}

function askSuggestions() {
  clearTimeout(suggest.timer);
  const text = $('query').value.trim();
  if (!text) { hideSuggestions(); return; }
  suggest.timer = setTimeout(async () => {
    const token = ++suggest.token;
    const items = await api.suggest(text);
    // By the time they arrive the search may have been started, or the field left.
    if (token !== suggest.token || document.activeElement !== $('query') || $('query').value.trim() !== text) return;
    showSuggestions(items);
  }, 180);
}

// ---------------------------------------------------------------- preview player
function audioDuration() { return Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : player.duration; }

function showTime() {
  const duration = audioDuration() || 0;
  const time = player.id == null || player.loading ? 0 : audio.currentTime;
  $('seek').max = duration || 1;
  if (!seeking) $('seek').value = time;
  $('current-time').textContent = clock(seeking ? Number($('seek').value) : time);
  $('duration').textContent = clock(duration);
}

function stopPreview() {
  player.token += 1;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  Object.assign(player, {id: null, title: '', duration: 0, loading: false});
}

async function togglePreview(video) {
  if (video.live) return;
  if (player.id === video.id) {
    if (player.loading) return;
    if (audio.paused) audio.play().catch(() => {}); else audio.pause();
    return;
  }
  const token = ++player.token;
  audio.pause();
  Object.assign(player, {id: video.id, title: video.title, duration: video.duration, loading: true});
  render();
  try {
    const source = await api.preview(video.id);
    if (token !== player.token) return;
    audio.src = source;
    audio.volume = Number($('volume').value);
    player.loading = false;
    await audio.play();
  } catch (error) {
    if (token !== player.token) return;
    stopPreview();
    if (!wasCancelled(error)) localError = t('Could not play the preview: {error}', {error: tm(errorText(error))});
  } finally {
    if (token === player.token) render();
  }
}

/** The result `step` places from the one that is playing, skipping live streams. */
function neighbour(step) {
  let index = results.findIndex(video => video.id === player.id);
  if (index < 0) index = step > 0 ? -1 : results.length;
  for (index += step; index >= 0 && index < results.length; index += step) if (!results[index].live) return results[index];
  return null;
}

function jump(step) {
  const video = neighbour(step);
  if (!video) return false;
  togglePreview(video);
  rows.get(video.id)?.row.scrollIntoView({block: 'nearest', behavior: 'smooth'});
  return true;
}

function renderPlayer() {
  const state = player.id == null ? 'idle' : player.loading ? 'loading' : 'ready';
  $('player').dataset.state = state;
  $('now-playing').textContent = state === 'idle' ? t('Press ▶ on a result to hear it before you download it.') : player.title;
  $('play').disabled = state !== 'ready';
  $('play').setAttribute('aria-label', t(state === 'ready' && !audio.paused ? 'Pause' : 'Play'));
  $('seek').disabled = state !== 'ready';
  $('prev').disabled = !neighbour(-1);
  $('next').disabled = !neighbour(1);
  setPlaying(state === 'ready' && !audio.paused);
  showTime();
}

// ---------------------------------------------------------------- queue
const READY = ['waiting', 'failed'];        // what the next press of Download takes
const RENAMABLE = ['waiting', 'failed'];    // an item already handed to the shell keeps its name
const REMOVABLE = ['waiting', 'failed', 'done'];
const readyItems = () => queue.filter(item => READY.includes(item.status));
const shownTitle = item => item.customName || item.title;

function addToQueue(videos) {
  let added = 0, live = 0;
  for (const video of videos) {
    if (video.live) { live += 1; continue; }
    const existing = queue.find(item => item.id === video.id);
    if (existing) {
      // Adding a finished one again puts it back in line.
      if (existing.status !== 'done') continue;
      Object.assign(existing, {status: 'waiting', progress: 0, phase: '', error: '', note: null, cancelled: false});
    } else {
      queue.push({id: video.id, title: video.title, author: video.author, duration: video.duration, thumbnail: video.thumbnail, customName: '',
        status: 'waiting', progress: 0, phase: '', error: '', note: null, cancelled: false});
    }
    checked.delete(video.id);
    added += 1;
  }
  if (live && !added) localError = t('A live stream cannot be downloaded; wait until it has ended.');
  else if (added > 1) noticeToast.show(t('{n} videos added to the queue.', {n: added}));
  render();
  return added;
}

function itemStatus(item) {
  if (item.status === 'running') {
    const percent = `${Math.round(item.progress * 100)}%`;
    if (item.phase === 'encode') return t('Encoding MP3 · {p}', {p: percent});
    if (item.phase === 'merge') return t('Putting picture and sound together…');
    if (item.phase === 'retry') return t('YouTube refused; trying another way…');
    return t('Downloading · {p}', {p: percent});
  }
  if (item.status === 'queued') return t('Next in line');
  if (item.status === 'done') {
    if (!item.note) return t('Saved');
    return item.note.want ? t('Saved · {got}p, not {want}p', item.note) : t('Saved · only {got}p was to be had', item.note);
  }
  if (item.status === 'failed') return tm(item.error) || t('Failed');
  if (item.cancelled) return t('Stopped');
  return [item.author, item.duration ? clock(item.duration) : ''].filter(Boolean).join(' · ') || t('Ready');
}

// Type a new name over the title. Enter or leaving the field saves, Esc cancels,
// and an empty name goes back to the video title.
function startRename(id) {
  const row = queueRows.get(id);
  const item = queue.find(entry => entry.id === id);
  if (!row || !item || row.endRename || !RENAMABLE.includes(item.status)) return;
  const editor = el('input', 'song-rename-input');
  editor.type = 'text';
  editor.spellcheck = false;
  editor.autocomplete = 'off';
  editor.maxLength = 180;
  editor.value = shownTitle(item);
  editor.setAttribute('aria-label', t('File name'));
  row.endRename = save => {
    row.endRename = null;
    const name = editor.value.trim();
    editor.remove();
    if (save) { item.customName = name === item.title ? '' : name; render(); }
  };
  editor.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return;  // Enter that finishes a Korean or Japanese syllable
    if (event.key === 'Enter') row.endRename?.(true);
    else if (event.key === 'Escape') row.endRename?.(false);
  });
  editor.addEventListener('blur', () => row.endRename?.(true));
  row.item.append(editor);
  editor.focus();
  editor.select();
}

function removeFromQueue(id) {
  const index = queue.findIndex(item => item.id === id && REMOVABLE.includes(item.status));
  if (index >= 0) queue.splice(index, 1);
  render();
}

function renderQueue() {
  const list = $('queue-list');
  for (const [id, row] of queueRows) {
    if (!queue.some(item => item.id === id)) { row.item.remove(); queueRows.delete(id); }
  }
  for (const item of queue) {
    let row = queueRows.get(item.id);
    if (!row) {
      const node = el('div', 'song-item');
      const main = el('button', 'song-main');
      main.type = 'button';
      const shot = el('span', 'q-thumb');
      const image = new Image();
      image.alt = '';
      image.addEventListener('error', () => image.remove());
      image.src = thumbnail(item);
      shot.append(image);
      const text = el('span', 'q-text');
      const title = el('span', 'song-title');
      const status = el('small');
      const statusText = el('span');
      status.append(statusText);
      text.append(title, status);
      main.append(shot, text);
      main.addEventListener('dblclick', () => startRename(item.id));
      const rename = el('button', 'song-rename', '✎');
      rename.type = 'button';
      rename.addEventListener('click', () => startRename(item.id));
      const remove = el('button', 'song-remove', '×');
      remove.type = 'button';
      remove.addEventListener('click', () => removeFromQueue(item.id));
      const bar = el('i');
      node.append(main, rename, remove, bar);
      row = {item: node, main, title, statusText, rename, remove, bar, endRename: null};
      queueRows.set(item.id, row);
    }
    if (list.children[queue.indexOf(item)] !== row.item) list.insertBefore(row.item, list.children[queue.indexOf(item)] ?? null);
    row.item.dataset.id = item.id;
    row.item.dataset.status = item.status;
    row.title.textContent = shownTitle(item);
    row.statusText.textContent = itemStatus(item);
    row.main.title = item.status === 'failed' ? `${shownTitle(item)}\n${tm(item.error)}`
      : item.status === 'done' && item.path ? `${shownTitle(item)}\n${item.path}`
      : item.customName ? `${item.customName}\n${item.title}` : item.title;
    const renamable = RENAMABLE.includes(item.status);
    if (!renamable) row.endRename?.(false);
    row.rename.hidden = !renamable;
    row.rename.title = t('Name the file (or double-click)');
    row.rename.setAttribute('aria-label', t('Name the file for {title}', {title: shownTitle(item)}));
    row.remove.hidden = !REMOVABLE.includes(item.status);
    row.remove.title = t('Remove');
    row.remove.setAttribute('aria-label', t('Remove {title}', {title: shownTitle(item)}));
    row.bar.style.width = `${item.status === 'running' ? Math.round(item.progress * 100) : 0}%`;
  }
  $('queue-rail').hidden = !queue.length;
  $('queue-count').textContent = queue.length;
  const finished = queue.some(item => item.status === 'done');
  $('clear-queue').textContent = t(finished ? 'Clear finished' : 'Clear all');
  $('clear-queue').hidden = !queue.some(item => REMOVABLE.includes(item.status));
}

function clearQueue() {
  const finished = queue.some(item => item.status === 'done');
  for (let index = queue.length - 1; index >= 0; index--) {
    const status = queue[index].status;
    if (finished ? status === 'done' : REMOVABLE.includes(status)) queue.splice(index, 1);
  }
  render();
}

// ---------------------------------------------------------------- downloading
async function addLink() {
  const url = $('link').value.trim();
  if (!url || linkBusy) return true;
  localError = '';
  linkBusy = true;
  render();
  try {
    const videos = await api.videoInfo(url);
    if (addToQueue(videos) || videos.some(video => queue.some(item => item.id === video.id))) $('link').value = '';
    return true;
  } catch (error) {
    localError = errorText(error);
    return false;
  } finally {
    linkBusy = false;
    render();
  }
}

async function startDownload() {
  if (batch || $('download').disabled) return;
  localError = '';
  if (!await addLink()) return;
  const items = readyItems();
  if (!items.length) return;
  for (const item of items) Object.assign(item, {status: 'queued', progress: 0, phase: '', error: '', note: null, cancelled: false});
  batch = {total: items.length, finished: 0, current: null};
  render();
  try {
    await api.startDownload(
      items.map(item => ({id: item.id, title: item.title, customName: item.customName || null, duration: item.duration})),
      {mode: controls.mode.value, resolution: $('resolution').value, dest: $('output').value.trim(),
       prefix: $('prefix').value.trim(), suffix: t(' (video only)')});
  } catch (error) {
    for (const item of items) item.status = 'waiting';
    batch = null;
    showError(error);
  }
}

function onDownload(event) {
  const item = queue.find(entry => entry.id === event.id);
  if (event.type === 'item-start' && item) {
    Object.assign(item, {status: 'running', progress: 0, phase: 'download'});
    if (batch) batch.current = item.id;
  } else if (event.type === 'progress' && item) {
    item.progress = event.fraction;
    item.phase = event.phase;
  } else if (event.type === 'downgraded' && item) {
    item.note = {want: event.want, got: event.got};
  } else if (event.type === 'item-done' && item) {
    if (event.ok) Object.assign(item, {status: 'done', progress: 1, path: event.path});
    else if (event.cancelled) Object.assign(item, {status: 'waiting', progress: 0, cancelled: true});
    else Object.assign(item, {status: 'failed', progress: 0, error: event.error || ''});
    if (batch && !event.cancelled) batch.finished += 1;
  } else if (event.type === 'finished') {
    for (const entry of queue) if (entry.status === 'queued' || entry.status === 'running') Object.assign(entry, {status: 'waiting', progress: 0});
    batch = null;
    if (event.cancelled) noticeToast.show(t('Stopped. What was not finished is back in the queue.'));
    else if (event.failed) localError = event.done
      ? t('{failed} could not be downloaded; {done} saved. Press Download to try again.', {failed: event.failed, done: event.done})
      : t('{failed} could not be downloaded. Press Download to try again.', {failed: event.failed});
    else noticeToast.show(event.done === 1 ? t('Saved 1 file.') : t('Saved {n} files.', {n: event.done}));
  }
  render();
}

// ---------------------------------------------------------------- rendering
function render() {
  renderResults();
  renderQueue();
  renderPlayer();

  const busy = Boolean(batch);
  const typed = Boolean($('link').value.trim());
  const ready = readyItems().length;
  const video = controls.mode.value !== 'audio';
  $('resolution').disabled = !video;
  $('quality-help').textContent = t(video ? 'A video that has no picture this large is saved at the largest it has.' : 'Audio is always taken at the best quality YouTube has.');
  $('add-link').disabled = !typed || linkBusy;
  $('add-link').textContent = t(linkBusy ? 'Reading…' : 'Add');
  $('download').disabled = busy || linkBusy || !(ready || typed) || !$('output').value.trim();
  $('download-label').textContent = ready ? t('Download {n}', {n: ready}) : t('Download');

  let status = t('Search YouTube or paste a link.');
  let fraction = 0;
  if (busy) {
    const current = queue.find(item => item.id === batch.current);
    fraction = (batch.finished + (current?.status === 'running' ? current.progress : 0)) / batch.total;
    status = current ? t('Downloading {title}', {title: shownTitle(current)}) : t('Starting the download…');
    $('progress-count').textContent = `${batch.finished} / ${batch.total}`;
  } else if (linkBusy) status = t('Reading the link…');
  else if (ready) status = ready === 1 ? t('1 video ready. Press Download.') : t('{n} videos ready. Press Download.', {n: ready});
  $('status').textContent = status;
  $('status-dot').classList.toggle('busy', busy);
  statusProgress({visible: busy, fraction, determinate: true});
  $('progress-count').hidden = !busy;
  $('cancel').hidden = !busy;
  $('tools-chip').disabled = busy;   // yt-dlp is not replaced under a running download

  errorToast.show(tm(localError));
}

// ---------------------------------------------------------------- start
async function start() {
  const [preferences, info] = await Promise.all([api.preferences(), api.info()]);
  about = info;
  $('version').textContent = ` · v${about.version}`;
  $('output').value = preferences.output || about.defaultOutput;
  $('prefix').value = preferences.prefix || '';
  if (preferences.resolution) $('resolution').value = preferences.resolution;
  if (THEMES.includes(preferences.theme)) applyTheme(preferences.theme);
  // The language: saved, or Windows's. Changing it redraws every text on the page.
  const savedLanguage = LANGUAGES.includes(preferences.language) ? preferences.language : '';
  if (savedLanguage !== languageChoice()) setLanguage(savedLanguage);

  controls.mode = segmented($('mode'), () => { savePreferences(); render(); });
  if (preferences.mode) controls.mode.value = preferences.mode;
  controls.language = segmented($('language'), value => {
    setLanguage(value === 'auto' ? '' : value);
    savePreferences();
    // The rows carry text of their own; they are drawn again in the new language.
    const kept = [...results], ticked = new Set(checked), top = $('results').scrollTop;
    clearResults();
    appendResults(kept);
    ticked.forEach(id => checked.add(id));
    $('results').scrollTop = top;
    showTools();
    showUpdate();
    render();
  });
  controls.language.value = savedLanguage || 'auto';
  themeToggle($('theme'), {themes: THEMES, get: currentTheme, set: theme => { applyTheme(theme); savePreferences(); }});
  errorToast = toaster($('error'), $('error-text'), $('dismiss-error'), {life: 0});
  noticeToast = toaster($('notice'), $('notice-text'), $('dismiss-notice'));
  statusProgress = progressTrack($('progress-track'));
  setPlaying = playMorph($('play'));
  $('dismiss-error').addEventListener('click', () => { localError = ''; });

  // search
  $('search').addEventListener('click', () => runSearch());
  $('query').addEventListener('input', askSuggestions);
  $('query').addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return;  // Enter that finishes a Korean or Japanese syllable
    if (event.key === 'Enter') { event.preventDefault(); runSearch(suggest.index >= 0 ? suggest.items[suggest.index] : undefined); }
    else if (event.key === 'ArrowDown' && suggest.items.length) { event.preventDefault(); moveSuggestion(1); }
    else if (event.key === 'ArrowUp' && suggest.items.length) { event.preventDefault(); moveSuggestion(-1); }
    else if (event.key === 'Escape') hideSuggestions();
  });
  $('query').addEventListener('blur', () => setTimeout(hideSuggestions, 120));
  $('results').addEventListener('scroll', maybeLoadMore, {passive: true});
  window.addEventListener('resize', maybeLoadMore);
  $('check-all').addEventListener('click', () => { for (const video of results) if (!video.live) checked.add(video.id); render(); });
  $('check-none').addEventListener('click', () => { checked.clear(); render(); });
  $('clear-results').addEventListener('click', () => {
    search.token += 1;
    Object.assign(search, {query: '', loading: false, more: false, exhausted: false, asked: 0, done: false});
    clearResults();
    render();
  });
  $('add-checked').addEventListener('click', () => addToQueue(results.filter(video => checked.has(video.id))));

  // preview player
  const autoplay = $('autoplay');
  autoplay.setAttribute('aria-checked', String(Boolean(preferences.autoplay)));
  pressable(autoplay);
  autoplay.addEventListener('click', () => {
    autoplay.setAttribute('aria-checked', String(autoplay.getAttribute('aria-checked') !== 'true'));
    savePreferences();
  });
  $('volume').value = typeof preferences.volume === 'number' ? preferences.volume : 0.75;
  $('volume').addEventListener('input', () => { audio.volume = Number($('volume').value); });
  $('volume').addEventListener('change', savePreferences);
  $('play').addEventListener('click', () => { if (audio.paused) audio.play().catch(() => {}); else audio.pause(); });
  $('prev').addEventListener('click', () => jump(-1));
  $('next').addEventListener('click', () => jump(1));
  $('seek').addEventListener('pointerdown', () => { seeking = true; });
  $('seek').addEventListener('input', () => { seeking = true; showTime(); });
  $('seek').addEventListener('change', () => { seeking = false; audio.currentTime = Number($('seek').value); showTime(); });
  audio.addEventListener('timeupdate', showTime);
  audio.addEventListener('durationchange', showTime);
  audio.addEventListener('play', render);
  audio.addEventListener('pause', render);
  audio.addEventListener('ended', () => {
    // With Autoplay on, the next result follows; otherwise the player stops at the end.
    if (autoplay.getAttribute('aria-checked') === 'true' && jump(1)) return;
    render();
  });
  audio.addEventListener('error', () => {
    if (player.id == null || player.loading) return;
    stopPreview();
    showError(t('Could not play the preview: {error}', {error: t('the sound could not be read')}));
  });

  // settings and queue
  $('link').addEventListener('input', render);
  $('link').addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) addLink(); });
  $('add-link').addEventListener('click', addLink);
  $('resolution').addEventListener('change', savePreferences);
  $('output').addEventListener('input', render);
  $('output').addEventListener('change', savePreferences);
  $('prefix').addEventListener('change', savePreferences);
  $('choose-folder').addEventListener('click', async () => {
    const path = await api.chooseFolder($('output').value.trim());
    if (path) { $('output').value = path; savePreferences(); render(); }
  });
  $('open-folder').addEventListener('click', () => api.openFolder($('output').value.trim()).catch(showError));
  $('clear-queue').addEventListener('click', clearQueue);
  $('download').addEventListener('click', startDownload);
  $('cancel').addEventListener('click', () => api.cancelDownload());
  api.onDownload(onDownload);

  // yt-dlp: the chip shows the version in use; a press looks for a newer one now.
  let checking = false;
  $('tools-chip').addEventListener('click', async () => {
    if (checking) return;
    checking = true;
    $('tools-chip').textContent = t('Looking for a newer yt-dlp…');
    try {
      const result = await api.updateTools();
      about.ytdlp = result.ytdlp;
      noticeToast.show(result.updated ? t('yt-dlp is now {version}.', {version: result.ytdlp}) : t('yt-dlp {version} is the newest.', {version: result.ytdlp}));
    } catch (error) { showError(error); }
    checking = false;
    showTools();
  });
  api.onToolsUpdated(result => {
    about.ytdlp = result.ytdlp;
    showTools();
    noticeToast.show(t('yt-dlp is now {version}.', {version: result.ytdlp}));
  });
  showTools();

  // The Ko-fi button appears once the app has been given a link.
  $('donate').hidden = !about.donateUrl;
  $('donate').addEventListener('click', () => api.openDonate().catch(showError));

  // A newer version on the release page: the installed app installs it, a portable copy opens the page.
  const updateToast = toaster($('update'), $('update-text'), $('dismiss-update'), {life: 0});
  let update = null, installing = false, dismissed = false;
  showUpdate = () => {
    if (!update || dismissed) return;
    $('update-go').textContent = t(installing ? 'Installing…' : update.portable ? 'Get it' : 'Install');
    $('update-go').disabled = installing;
    updateToast.show(t('UT Downloader {version} is out (this is {current}).', {version: update.version, current: update.current}));
  };
  const offerUpdate = info => {
    if (!info || update?.version === info.version) return;
    update = info;
    dismissed = false;
    showUpdate();
  };
  $('dismiss-update').addEventListener('click', () => { dismissed = true; });
  $('update-go').addEventListener('click', async () => {
    if (!update || installing) return;
    try {
      if (update.portable) { await api.openReleasePage(); return; }
      installing = true;
      showUpdate();
      await api.installUpdate();
    } catch (error) {
      installing = false;
      showUpdate();
      showError(error);
    }
  });
  api.onUpdate(offerUpdate);
  api.pendingUpdate().then(offerUpdate).catch(() => {});

  // Nothing is dropped on this window; a dropped link or file must not replace the page.
  for (const type of ['dragover', 'drop']) window.addEventListener(type, event => event.preventDefault());
  window.addEventListener('contextmenu', event => { if (!event.target.closest('input')) event.preventDefault(); });

  render();
  $('query').focus();
}

function showTools() {
  $('tools-chip').hidden = !about.ytdlp;
  $('tools-chip').textContent = `yt-dlp ${about.ytdlp ?? ''}`;
}

start().catch(error => {
  $('status').textContent = t('Could not start: {error}', {error: errorText(error)});
});
