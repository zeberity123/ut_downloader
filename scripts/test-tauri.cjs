// Window test: starts the Tauri build of UT Downloader with an empty profile, drives its WebView2
// window through Playwright over the Chrome DevTools Protocol, and goes through what a user does:
// the first-start tools download, a search, a preview, the queue, and one download in each format.
// It talks to the real YouTube and GitHub, so it needs the internet. Screenshots go to
// diagnostics/tauri-*.png.
//
//   node scripts/test-tauri.cjs                         (src-tauri/target/debug/ut-downloader.exe)
//   set UT_DOWNLOADER_TEST_APP=<path to the exe>        (a release build instead)
//   The tools archive is served from dist\ by a local web server standing in for the GitHub release
//   (packaging\build.ps1 -Stage tools makes it). yt-dlp always comes from its own release page.
//   set UT_DOWNLOADER_TEST_REAL=1                       (the published release instead of the local servers)
//   The debug build should be compiled with
//     TAURI_CONFIG={"plugins":{"updater":{"dangerousInsecureTransportProtocol":true}}}
//   so the update check can use the local server; without it that one step is skipped.
const {chromium} = require('playwright');
const {spawn, spawnSync} = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const diagnostics = path.join(root, 'diagnostics');
const output = path.join(diagnostics, 'tauri-output');
const profile = path.join(diagnostics, 'tauri profile 테스트');   // a space and Korean in the path, as in many user folders
const PORT = 9343, FILES_PORT = 9344, UPDATE_PORT = 9345;
const TOOLS_VERSION = /TOOLS_VERSION: &str = "([^"]+)"/.exec(fs.readFileSync(path.join(root, 'src-tauri', 'src', 'tools.rs'), 'utf8'))[1];
const VIDEO = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';   // "Me at the zoo", 19 seconds
const PLAYLIST = 'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf';   // two lectures
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const step = text => console.log(`· ${text}`);

async function waitFor(check, {timeout = 30000, every = 300, what = 'condition'} = {}) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    try { const value = await check(); if (value) return value; } catch {}
    await sleep(every);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

function probe(file) {
  const result = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,height:format=duration', '-of', 'json', file], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(result.stdout);
  return {duration: Number(data.format.duration), kinds: data.streams.map(stream => stream.codec_type).sort().join('+'),
    codecs: data.streams.map(stream => stream.codec_name), height: data.streams.find(stream => stream.height)?.height ?? 0};
}

(async () => {
  for (const dir of [output, profile]) { fs.rmSync(dir, {recursive: true, force: true}); fs.mkdirSync(dir, {recursive: true}); }
  const exe = process.env.UT_DOWNLOADER_TEST_APP || path.join(root, 'src-tauri', 'target', 'debug', 'ut-downloader.exe');
  assert.ok(fs.existsSync(exe), `${exe} exists (cargo build in src-tauri first)`);
  // UT_DOWNLOADER_TEST_REAL=1 lets the app fetch its tools and look for updates on GitHub, as an installed copy does.
  const real = Boolean(process.env.UT_DOWNLOADER_TEST_REAL);
  const archive = path.join(root, 'dist', `UT-Downloader-${TOOLS_VERSION}-tools.7z`);
  if (!real) assert.ok(fs.existsSync(archive) && fs.existsSync(`${archive}.sha256`), `${archive} and its .sha256 exist (packaging\\build.ps1 -Stage tools)`);
  const files = spawn('python', ['-m', 'http.server', String(FILES_PORT), '--bind', '127.0.0.1'], {cwd: path.join(root, 'dist'), stdio: 'ignore'});
  // A release page claiming version 99.0.0: the app must offer it.
  const updateDir = path.join(diagnostics, 'update-test');
  fs.mkdirSync(updateDir, {recursive: true});
  fs.writeFileSync(path.join(updateDir, 'latest.json'), JSON.stringify({version: '99.0.0', notes: 'test', pub_date: '2026-01-01T00:00:00Z',
    platforms: {'windows-x86_64': {signature: 'dW50cnVzdGVkIGNvbW1lbnQ6IHRlc3QK', url: `http://127.0.0.1:${UPDATE_PORT}/nothing.exe`}}}));
  const updates = spawn('python', ['-m', 'http.server', String(UPDATE_PORT), '--bind', '127.0.0.1'], {cwd: updateDir, stdio: 'ignore'});

  // An empty profile: the app keeps its tools, previews, preferences and browser data there, so the
  // first start is a real first start and nothing of an installed copy is touched.
  const env = {...process.env, UT_DOWNLOADER_DATA_DIR: profile, WEBVIEW2_USER_DATA_FOLDER: path.join(profile, 'webview'),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT} --lang=en-US --autoplay-policy=no-user-gesture-required`,
    ...(real ? {} : {UT_DOWNLOADER_TOOLS_BASE: `http://127.0.0.1:${FILES_PORT}/`, UT_DOWNLOADER_UPDATE_URL: `http://127.0.0.1:${UPDATE_PORT}/latest.json`}),
    UT_DOWNLOADER_DONATE_URL: 'https://ko-fi.com/example'};
  let app, browser, page;
  const errors = [];
  async function launch() {
    app = spawn(exe, [], {cwd: root, stdio: 'ignore', env});
    await waitFor(() => fetch(`http://127.0.0.1:${PORT}/json/version`).then(r => r.ok), {timeout: 60000, what: 'the window'});
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    page = await waitFor(() => browser.contexts().flatMap(c => c.pages()).find(p => /^(tauri:\/\/|http:\/\/tauri\.localhost)/.test(p.url())), {what: 'the page'});
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  }
  async function quit() {
    if (browser) await browser.close().catch(() => {});
    browser = null;
    if (app) {
      // Asked to close first, as the X button does, so the app tidies up; forced only if it stays.
      spawnSync('taskkill', ['/pid', String(app.pid)], {stdio: 'ignore'});
      for (let i = 0; i < 40 && app.exitCode === null; i++) await sleep(250);
      if (app.exitCode === null) spawnSync('taskkill', ['/pid', String(app.pid), '/t', '/f'], {stdio: 'ignore'});
    }
    app = null;
    await sleep(1000);
  }
  // The page may have finished loading before Playwright attached, so its address is read, not awaited.
  const onPage = async pattern => {
    await waitFor(() => pattern.test(page.url()), {timeout: 20000, what: `the page ${pattern}`});
    await page.waitForFunction(() => document.readyState === 'complete', null, {timeout: 20000});
  };
  const shot = name => page.screenshot({path: path.join(diagnostics, `tauri-${name}.png`)});
  const text = selector => page.locator(selector).textContent();
  try {
    await launch();

    // ---- first start: the tools
    step('first start shows the setup page');
    await onPage(/setup\.html/);
    await page.waitForFunction(() => document.querySelector('#folder')?.textContent.includes('tools'));
    assert.ok((await text('#folder')).startsWith(profile), 'the tools go into the test profile');
    await shot('setup');
    await page.locator('#dl-button').click();
    await page.waitForFunction(() => document.querySelector('#dl').dataset.state === 'run');
    await sleep(1500);
    await shot('setup-running');
    step('tools download, then the app opens');
    await page.waitForURL(/index\.html/, {timeout: 300000});
    await page.waitForFunction(() => document.querySelector('#version')?.textContent.includes('v'), null, {timeout: 20000});
    const tools = path.join(profile, 'tools');
    for (const file of ['ffmpeg.exe', 'qjs.exe', 'yt-dlp/yt-dlp.exe', 'tools.json']) assert.ok(fs.existsSync(path.join(tools, file)), `${file} is installed`);
    const manifest = JSON.parse(fs.readFileSync(path.join(tools, 'tools.json'), 'utf8'));
    assert.equal(manifest.bundle, TOOLS_VERSION);
    assert.match(manifest.ytdlp, /^\d{4}\.\d+\.\d+/, 'yt-dlp version recorded');
    assert.equal(await text('#tools-chip'), `yt-dlp ${manifest.ytdlp}`, 'the header shows the yt-dlp version');
    // Only a debug build takes the Ko-fi link from the environment; a release has it built in, and has none yet.
    const debug = /target.debug/.test(exe);
    assert.equal(await page.locator('#donate').isVisible(), debug, debug ? 'the Support button shows when a Ko-fi link is set' : 'no Support button without a Ko-fi link');
    assert.equal(await page.locator('#queue-rail').isVisible(), false, 'no queue rail while the queue is empty');
    await shot('empty');

    // ---- search, suggestions, more results
    step('suggestions');
    await page.locator('#query').click();
    await page.keyboard.type('me at the zo', {delay: 40});
    await page.waitForFunction(() => !document.querySelector('#suggest').hidden && document.querySelectorAll('#suggest li').length > 0, null, {timeout: 15000});
    await shot('suggest');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#suggest').isVisible(), false, 'Escape closes the suggestions');
    step('search');
    await page.locator('#query').fill('me at the zoo jawed');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('#results .result').length >= 10, null, {timeout: 60000});
    const first = await page.locator('#results .result').count();
    assert.ok(first >= 10, `first page of results (${first})`);
    await page.waitForFunction(() => [...document.querySelectorAll('#results .shot img')].some(image => image.naturalWidth > 0), null, {timeout: 20000});
    await shot('results');
    step('scrolling loads more');
    await page.locator('#results').evaluate(list => { list.scrollTop = list.scrollHeight; });
    await page.waitForFunction(count => document.querySelectorAll('#results .result').length > count, first, {timeout: 60000});
    await page.locator('#results').evaluate(list => { list.scrollTop = 0; });

    // ---- preview
    step('preview plays');
    await page.locator('#results .result:not(:has(.dur.live)) .preview').first().click();
    await page.waitForFunction(() => document.querySelector('#player').dataset.state === 'ready' && document.querySelector('#play').getAttribute('aria-pressed') === 'true', null, {timeout: 90000});
    await page.waitForFunction(() => document.querySelector('#current-time').textContent !== '0:00', null, {timeout: 20000});
    assert.notEqual(await text('#duration'), '0:00', 'the preview has a length');
    await shot('preview');
    await page.locator('#play').click();
    await page.waitForFunction(() => document.querySelector('#play').getAttribute('aria-pressed') === 'false');

    // ---- queue: tick two, add them, rename, remove
    step('queue');
    const rowsToTick = page.locator('#results .result:not(:has(.dur.live))');
    await rowsToTick.nth(0).locator('.check').click();
    await rowsToTick.nth(1).locator('.result-text').click();
    assert.match(await text('#checked-count'), /^2 /);
    await page.locator('#add-checked').click();
    await page.waitForFunction(() => document.querySelectorAll('#queue-list .song-item').length === 2);
    assert.equal(await text('#queue-count'), '2');
    assert.equal(await text('#download-label'), 'Download 2');
    await page.locator('#clear-queue').click();
    assert.equal(await page.locator('#queue-rail').isVisible(), false, 'Clear all empties the queue');
    step('a playlist link adds its videos');
    await page.locator('#link').fill(PLAYLIST);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('#queue-list .song-item').length >= 2, null, {timeout: 90000});
    assert.equal(await page.locator('#link').inputValue(), '', 'the link field is emptied');
    await page.locator('#queue-list .song-item').first().hover();
    await page.locator('#queue-list .song-item .song-remove').first().click();
    await page.locator('#clear-queue').click();
    assert.equal(await page.locator('#queue-rail').isVisible(), false);
    step('a link that is not YouTube is refused');
    await page.locator('#link').fill('https://example.com/watch?v=jNQXAC9IVRw');
    await page.locator('#add-link').click();
    await page.waitForFunction(() => document.querySelector('#error')?.hidden === false);
    assert.equal(await text('#error-text'), 'Paste a YouTube link.');
    await page.locator('#dismiss-error').click();
    await page.locator('#link').fill('');

    // ---- a link, renamed, downloaded as video
    step('adding a link');
    await page.locator('#output').fill(output);
    await page.locator('#output').dispatchEvent('change');
    await page.locator('#link').fill(VIDEO);
    await page.locator('#add-link').click();
    await page.waitForFunction(() => document.querySelectorAll('#queue-list .song-item').length === 1, null, {timeout: 90000});
    assert.equal(await text('#queue-list .song-title'), 'Me at the zoo');
    await page.locator('#queue-list .song-main').dblclick();
    await page.locator('.song-rename-input').fill('Zoo: 테스트?');
    await page.keyboard.press('Enter');
    assert.equal(await text('#queue-list .song-title'), 'Zoo: 테스트?');
    await page.locator('#resolution').selectOption('240');
    step('video download');
    await page.locator('#download').click();
    await page.waitForFunction(() => document.querySelector('#queue-list .song-item')?.dataset.status === 'running', null, {timeout: 30000});
    await shot('downloading');
    await page.waitForFunction(() => ['done', 'failed'].includes(document.querySelector('#queue-list .song-item')?.dataset.status), null, {timeout: 240000});
    assert.equal(await page.locator('#queue-list .song-item').getAttribute('data-status'), 'done', await page.locator('#queue-list .song-main').getAttribute('title'));
    const video = path.join(output, 'Zoo_ 테스트_.mp4');
    assert.ok(fs.existsSync(video), `${video} exists; folder has: ${fs.readdirSync(output).join(', ')}`);
    const videoFacts = probe(video);
    assert.equal(videoFacts.kinds, 'audio+video', 'the mp4 has picture and sound');
    assert.ok(videoFacts.height > 0 && videoFacts.height <= 240, `height ${videoFacts.height} is at most 240`);
    assert.ok(Math.abs(videoFacts.duration - 19) < 2, `duration ${videoFacts.duration}`);
    await shot('done');

    // ---- the same video again as MP3: nothing is overwritten, the bar reaches the end
    step('audio download');
    await page.locator('#mode [data-value=audio]').click();
    assert.equal(await page.locator('#resolution').isDisabled(), true, 'quality does not apply to audio');
    await page.locator('#prefix').fill('live');
    await page.locator('#clear-queue').click();
    await page.locator('#link').fill(VIDEO);
    await page.locator('#download').click();   // Download also adds what is typed in the link field
    await page.waitForFunction(() => document.querySelector('#queue-list .song-item')?.dataset.status === 'done', null, {timeout: 240000});
    const audio = path.join(output, 'live_Me at the zoo.mp3');
    assert.ok(fs.existsSync(audio), `${audio} exists; folder has: ${fs.readdirSync(output).join(', ')}`);
    const audioFacts = probe(audio);
    assert.deepEqual([audioFacts.kinds, audioFacts.codecs[0]], ['audio', 'mp3']);
    assert.ok(Math.abs(audioFacts.duration - 19) < 2, `duration ${audioFacts.duration}`);

    // ---- video only
    step('video-only download');
    await page.locator('#mode [data-value=video-only]').click();
    await page.locator('#prefix').fill('');
    await page.locator('#clear-queue').click();
    await page.locator('#link').fill(VIDEO);
    await page.locator('#download').click();
    await page.waitForFunction(() => document.querySelector('#queue-list .song-item')?.dataset.status === 'done', null, {timeout: 240000});
    const silent = path.join(output, 'Me at the zoo (video only).mp4');
    assert.ok(fs.existsSync(silent), `${silent} exists; folder has: ${fs.readdirSync(output).join(', ')}`);
    assert.equal(probe(silent).kinds, 'video', 'no sound in the video-only file');
    assert.deepEqual(fs.readdirSync(output).filter(name => name.startsWith('_utdl_')), [], 'no temporary files are left');

    // ---- cancelling puts the item back and leaves no file
    step('cancel');
    await page.locator('#mode [data-value=video]').click();
    await page.locator('#resolution').selectOption('best');
    await page.locator('#clear-queue').click();
    await page.locator('#link').fill('https://www.youtube.com/watch?v=aqz-KE-bpKQ');   // Big Buck Bunny, 10 minutes, 4K
    await page.locator('#download').click();
    await page.waitForFunction(() => document.querySelector('#queue-list .song-item')?.dataset.status === 'running', null, {timeout: 120000});
    await sleep(4000);
    await page.locator('#cancel').click();
    await page.waitForFunction(() => document.querySelector('#queue-list .song-item')?.dataset.status === 'waiting' && document.querySelector('#cancel').hidden, null, {timeout: 30000});
    await sleep(1500);
    assert.deepEqual(fs.readdirSync(output).filter(name => name.startsWith('_utdl_') || /Bunny/i.test(name)), [], 'cancelling leaves nothing behind');

    // ---- themes and languages
    step('themes and languages');
    const themes = [];
    for (let i = 0; i < 4; i++) {
      await page.locator('#theme').click();
      await sleep(900);
      const theme = await page.evaluate(() => document.documentElement.dataset.theme);
      themes.push(theme);
      await shot(`theme-${theme}`);
    }
    assert.deepEqual([...themes].sort(), ['dark', 'light', 'theme1', 'theme2'], 'the button steps through four themes');
    for (const [language, word] of [['ko', '검색'], ['ja', '検索'], ['zh', '搜索'], ['en', 'Search']]) {
      await page.locator(`#language [data-value=${language}]`).click();
      assert.equal(await text('#search'), word, `${language} interface`);
      if (language === 'ko') await shot('korean');
    }
    const preferences = JSON.parse(fs.readFileSync(path.join(profile, 'config', 'preferences.json'), 'utf8'));
    assert.equal(preferences.language, 'en');
    assert.equal(preferences.output, output);
    assert.equal(preferences.mode, 'video');

    // ---- the update toast (needs the debug build compiled to accept http; see the header)
    const offered = await page.waitForFunction(() => document.querySelector('#update')?.hidden === false, null, {timeout: 8000}).then(() => true, () => false);
    if (offered) {
      assert.match(await text('#update-text'), /99\.0\.0/);
      step('update toast offers 99.0.0');
      await shot('update');
    } else step('update toast skipped (this build only accepts https for updates)');

    // ---- an old yt-dlp is replaced on the next start, without being asked
    step('restart with an old yt-dlp');
    await quit();
    assert.equal(fs.existsSync(path.join(profile, 'preview')), false, 'the previews are removed when the app closes');
    fs.writeFileSync(path.join(tools, 'tools.json'), JSON.stringify({bundle: TOOLS_VERSION, ytdlp: '2020.01.01'}));
    await launch();
    await onPage(/localhost\/(index\.html)?$/);   // opened directly, the app's page is the root address
    await page.waitForFunction(() => document.querySelector('#tools-chip')?.textContent === 'yt-dlp 2020.01.01', null, {timeout: 20000});
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), themes.at(-1), 'the theme is remembered');
    await page.waitForFunction(version => document.querySelector('#tools-chip')?.textContent === `yt-dlp ${version}`, manifest.ytdlp, {timeout: 180000});
    assert.equal(JSON.parse(fs.readFileSync(path.join(tools, 'tools.json'), 'utf8')).ytdlp, manifest.ytdlp, 'the new version is recorded');
    assert.ok(fs.existsSync(path.join(tools, 'yt-dlp', 'yt-dlp.exe')), 'yt-dlp is in place');
    assert.deepEqual(fs.readdirSync(tools).filter(name => /\.(new|old|part)$/.test(name)), [], 'nothing is left over from the swap');
    step('and still searches, in Korean');
    await page.locator('#query').fill('아이유 좋은 날');
    await page.locator('#search').click();
    await page.waitForFunction(() => document.querySelectorAll('#results .result').length >= 10, null, {timeout: 60000});

    assert.deepEqual(errors, [], 'no errors on the page');
    console.log('window test passed');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await quit();
    files.kill();
    updates.kill();
  }
})();
