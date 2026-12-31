// updates.js: is there a newer 4horizon? (lang-58, lang-72)
//
// Once shortly after the start, then every hour, and when the window comes back (focused again, or shown from the tray: at most once every
// 10 minutes), the app asks GitHub which release of venom1337idle/4horizon is the latest published one
// (https://api.github.com/repos/venom1337idle/4horizon/releases/latest: drafts are never answered). If its version is newer than this one, the window
// shows an "Update" button; pressing it opens that release's page in the browser, where the new installer is downloaded and run, as before.
// lang-73: on Windows the press also opens the installer's own link (the asset "4horizon-Setup-<version>.exe" of that release, only from this repository's
// releases/download/ address), so the browser starts the download at once while the page with the notes is on screen. Linux does the same with its
// AppImage ("4horizon-<version>.AppImage"). A Mac gets the page only (there is no installer for it), and so does any system when the answer has no such file.
// Nothing is sent but the request (like any web request, GitHub sees the IP address).
// If GitHub cannot be reached, nothing happens: the button simply does not show.
// lang-72: when an answer comes, the window is told at once ('update:changed'), so the button shows about 20 s after the start, not up to 10 min later.
// lang-91: the installed app (Windows) and the AppImage (Linux) download the new version by themselves, with electron-updater: it reads latest.yml (Linux:
// latest-linux.yml) of the release, takes only the parts that changed when it can (.blockmap), and checks the whole file against the SHA-512 written there.
// Only when the file is ready does the button show, as "Restart to update": the press closes the app, installs and opens it again. It never restarts by itself.
// On Windows a file that is ready is also installed when the app is quit; not when the PC is shut down (Electron does not say "quit" then), so it is never cut half way.
// When it cannot be downloaded (no latest.yml, no connection, an antivirus) the button is the one of before: the page and the installer in the browser.
// Run from the source (npm start) and on a Mac nothing is downloaded: the page only.

let electron = null;
try { electron = require('electron'); } catch (e) {}
const https = require('https'), fs = require('fs'), path = require('path');

const REPO = 'venom1337idle/4horizon';
const API = 'https://api.github.com/repos/' + REPO + '/releases/latest';
const PAGE = 'https://github.com/' + REPO + '/releases/';
const FIRST_MS = 20000, EVERY_MS = 3600e3, AGAIN_MS = 10 * 60e3, TIMEOUT_MS = 10000;          // (AGAIN_MS: the least time between two checks when the window comes back)

const DOWNLOAD = PAGE + 'download/';
const state = { latest: null, url: null, exe: null, checkedAt: 0, error: '', checks: 0 };
let now = () => Date.now();
let platform = () => process.platform;
let fetchLatest = () => new Promise((resolve, reject) => {           // GitHub's answer: { tag_name, html_url, draft, prerelease }
  const req = https.get(API, { headers: { 'User-Agent': '4horizon', Accept: 'application/vnd.github+json' }, timeout: TIMEOUT_MS }, res => {
    let body = ''; res.setEncoding('utf8');
    res.on('data', c => { body += c; if (body.length > 2e6) req.destroy(new Error('answer too long')); });
    res.on('end', () => { if (res.statusCode !== 200) return reject(new Error('GitHub answered ' + res.statusCode)); try { resolve(JSON.parse(body)); } catch (e) { reject(new Error('answer not readable')); } });
  });
  req.on('timeout', () => req.destroy(new Error('no answer in ' + TIMEOUT_MS / 1000 + ' s')));
  req.on('error', reject);
});

const version = () => { try { return String(electron && electron.app && electron.app.getVersion ? electron.app.getVersion() : '') || '0.0.0'; } catch (e) { return '0.0.0'; } };
const parts = v => { const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v || '').trim()); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null; };
function newer(a, b) {                                                   // is version a newer than version b?
  const x = parts(a), y = parts(b); if (!x || !y) return false;
  for (let i = 0; i < 3; i++) { if (x[i] !== y[i]) return x[i] > y[i]; }
  return false;
}
const okUrl = u => typeof u === 'string' && u.startsWith(PAGE) && !/[\s"'<>]/.test(u);
// lang-73: the installer of a release for this system: the asset named exactly "4horizon-Setup-<version>.exe" (Linux: "4horizon-<version>.AppImage"),
// at this repository's releases/download/ address; else null
const installerName = ver => (platform() === 'linux' ? '4horizon-' + ver + '.AppImage' : '4horizon-Setup-' + ver + '.exe');
function installerOf(r, ver) {
  const list = r && Array.isArray(r.assets) ? r.assets.slice(0, 40) : [];
  const want = installerName(ver);
  for (const a of list) {
    if (!a || typeof a !== 'object' || a.name !== want) continue;
    const u = a.browser_download_url;
    if (typeof u === 'string' && u.startsWith(DOWNLOAD) && /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(u.slice(DOWNLOAD.length)) && u.endsWith('/' + want)) return u;          // exactly <tag>/<file>, nothing else in the path
  }
  return null;
}

// ---------- lang-91: the new version, downloaded and installed by the app ----------
const TRIES = 3, RETRY_MS = 50 * 60e3;                                   // (a download that fails is tried again an hour later, three times at most for one version: each may be the whole 117 MB)
const STALL_MS = 10 * 60e3, BYE_MS = 700;                                // (no progress for this long: the button of before shows; the message is seen before the window closes)
const auto = { state: '', version: null, file: null, percent: 0, bytes: 0, error: '', at: 0, installing: false, tries: 0 };          // state: '' | 'downloading' | 'ready' | 'failed'
let updater = null, loadUpdater = () => require('electron-updater').autoUpdater;          // (loaded only when there is something to download)
let startLater = file => {                                                // Linux: opens the new AppImage once this copy has closed (only one copy may run), for a minute at most
  const env = Object.assign({}, process.env); ['APPIMAGE', 'APPDIR', 'ARGV0', 'OWD', 'APPIMAGE_EXIT_AFTER_INSTALL'].forEach(k => { delete env[k]; });
  require('child_process').spawn('/bin/sh', ['-c', 'n=0; while kill -0 "$1" 2>/dev/null && [ $n -lt 200 ]; do sleep 0.3; n=$((n+1)); done; exec "$2"', 'sh', String(process.pid), file], { detached: true, stdio: 'ignore', env: env }).unref();
};
// only the installed app on Windows, and an AppImage in a folder that can be written (its file is replaced by the new one)
function canAuto() {
  try {
    if (!electron.app.isPackaged) return false;
    if (platform() === 'win32') return true;
    if (platform() !== 'linux' || !process.env.APPIMAGE) return false;
    fs.accessSync(path.dirname(process.env.APPIMAGE), fs.constants.W_OK); return true;
  } catch (e) { return false; }
}
// for the report: the reason only, never a path of this computer or an address
const plain = e => String(e && e.message || e).split('\n')[0].replace(/https?:\/\/\S+/g, '(address)').replace(/(?:[A-Za-z]:)?[\\/][^'":*?<>|]*/g, '(path)').slice(0, 80);
function failed(e) {
  auto.state = 'failed'; auto.installing = false; auto.at = now(); auto.file = null; auto.error = ((e && e.code ? e.code + ' ' : '') + plain(e)).trim().slice(0, 100);
  tell();
}
function theUpdater() {
  if (updater) return updater;
  const u = loadUpdater();
  u.logger = null; u.autoDownload = true; u.allowPrerelease = false; u.allowDowngrade = false; u.disableWebInstaller = true;
  u.autoInstallOnAppQuit = platform() === 'win32';
  u.on('download-progress', p => { auto.at = now(); if (p) { auto.percent = Math.max(0, Math.min(100, Math.round(Number(p.percent) || 0))); auto.bytes = Number(p.total) || 0; } });
  u.on('update-downloaded', i => {
    if (!i || !newer(i.version, version())) return;
    auto.state = 'ready'; auto.version = parts(i.version).join('.'); auto.file = i.downloadedFile || null; auto.percent = 100; auto.error = '';
    tell();
  });
  u.on('error', e => { if (auto.state) failed(e); });
  return (updater = u);
}
const downloading = () => auto.state === 'downloading' && now() - auto.at < STALL_MS;
function download() {                                                    // after a check that found a newer release
  if (!canAuto() || auto.installing || downloading() || (auto.state === 'ready' && !newer(state.latest, auto.version))) return false;
  if (auto.version !== state.latest) auto.tries = 0;
  else if (auto.tries >= TRIES || (auto.tries && now() - auto.at < RETRY_MS)) return false;
  auto.tries++;
  Object.assign(auto, { state: 'downloading', version: state.latest, file: null, percent: 0, bytes: 0, error: '', at: now() });
  try {
    Promise.resolve(theUpdater().checkForUpdates()).then(r => {
      if (!r || !r.isUpdateAvailable) { if (auto.state === 'downloading') failed(new Error('nothing newer in the release files')); return; }
      if (r.downloadPromise) r.downloadPromise.catch(failed);
    }).catch(failed);
  } catch (e) { failed(e); return false; }
  return true;
}
// "Restart to update": Windows: the installer, without questions, starts the app again when it is done. Linux: the file of the AppImage is replaced, then the new one is opened.
function install() {
  if (auto.installing) return { ok: true, restarting: true };
  if (auto.file && !fs.existsSync(auto.file)) { failed(new Error('the downloaded file is gone')); return null; }
  auto.installing = true;
  setTimeout(() => {
    try {
      if (platform() !== 'linux') { updater.quitAndInstall(true, true); return; }
      let file = process.env.APPIMAGE; updater.once('appimage-filename-updated', f => { file = f; });
      updater.quitAndInstall(true, false);
      if (auto.state === 'ready') startLater(file);                      // (a failure was told by the 'error' event, before this line)
    } catch (e) { failed(e); }
  }, BYE_MS);
  return { ok: true, restarting: true };
}

let busy = false;
async function check() {
  state.checks++; busy = true;
  try {
    const r = await fetchLatest();
    if (!r || typeof r !== 'object' || r.draft || r.prerelease || !parts(r.tag_name)) throw new Error('no published release');
    state.latest = parts(r.tag_name).join('.');
    state.url = okUrl(r.html_url) ? r.html_url : PAGE + 'latest';
    state.exe = installerOf(r, state.latest);
    state.error = '';
  } catch (e) { state.error = String(e && e.message || e).slice(0, 80); }
  busy = false;
  state.checkedAt = now();
  if (!state.error && state.latest && newer(state.latest, version())) download();
  tell();
  return info();
}

// lang-72: the window reads the answer as soon as it is there (it asks with update:get, as before)
function tell() {
  try { for (const w of electron.BrowserWindow.getAllWindows()) { if (w && !w.isDestroyed() && w.webContents && !w.webContents.isDestroyed()) w.webContents.send('update:changed'); } } catch (e) {}
}

// lang-72: the window came back: ask again, but not before the first check, not twice at once, and at most once every 10 minutes
// (GitHub answers only 60 questions an hour from one address without a login)
function checkSoon() {
  if (busy || !state.checkedAt || now() - state.checkedAt < AGAIN_MS) return false;
  check(); return true;
}

// what the window shows: this version, whether a newer one is out, and whether pressing Update also starts the installer's download (Windows or Linux, with the asset found)
const installerUse = () => ((platform() === 'win32' || platform() === 'linux') && !!state.exe);
function info() {
  const v = version();
  return { version: v, latest: state.latest, available: !!(state.latest && newer(state.latest, v)), url: state.url, installer: installerUse(), installerFound: !!state.exe,
    checkedSec: state.checkedAt ? Math.round((now() - state.checkedAt) / 1000) : null, error: state.error || null, checks: state.checks,
    ready: auto.state === 'ready' ? auto.version : null, downloading: downloading(), auto: { can: canAuto(), state: auto.state, percent: auto.percent, mb: Math.round(auto.bytes / 1e5) / 10, error: auto.error || null } };
}

function open() {                                                         // the page of the newer release, in the browser (only this repository's), then the installer's link on Windows and Linux
  const i = info();
  if (i.ready) { const r = install(); if (r) return r; }                  // lang-91 (null: its file is gone, so the page, as before)
  if (!i.available) return { ok: false, reason: 'no update' };
  const u = okUrl(i.url) ? i.url : PAGE + 'latest';
  try {
    electron.shell.openExternal(u);
    if (i.installer) { try { electron.shell.openExternal(state.exe); } catch (e) { return { ok: true, installer: false }; } }
    return { ok: true, installer: i.installer };
  } catch (e) { return { ok: false, reason: String(e && e.message || e).slice(0, 60) }; }
}

// the "i" after the version in the top bar: the page of the version in use. A version that is newer than GitHub's latest release has no page yet (not released): the list of releases
function pageOf() { const v = version(); return !parts(v) || v === '0.0.0' || (state.latest && newer(v, state.latest)) ? PAGE : PAGE + 'tag/v' + parts(v).join('.'); }
async function openPage() { try { await electron.shell.openExternal(pageOf()); return { ok: true }; } catch (e) { return { ok: false, reason: String(e && e.message || e).slice(0, 60) }; } }

let timers = [];
function init() {
  if (!electron || !electron.ipcMain || !electron.ipcMain.handle) return;
  const ours = e => { try { return !!(e && e.sender && electron.BrowserWindow.fromWebContents(e.sender)); } catch (x) { return false; } };
  electron.ipcMain.handle('update:get', e => (ours(e) ? info() : null));
  electron.ipcMain.handle('update:open', e => (ours(e) ? open() : null));
  electron.ipcMain.handle('update:page', e => (ours(e) ? openPage() : null));
  const start = () => { timers.push(setTimeout(check, FIRST_MS)); timers.push(setInterval(check, EVERY_MS)); };
  try { if (electron.app.isReady && electron.app.isReady()) start(); else electron.app.whenReady().then(start); } catch (e) {}
  try { electron.app.on('browser-window-focus', () => checkSoon()); } catch (e) {}          // lang-72: focused again, or shown from the tray
}

module.exports = { init, check, checkSoon, info, open, openPage, newer, installerOf, REPO, API, EVERY_MS, AGAIN_MS,
  _setFetch: f => { fetchLatest = f; }, _setNow: f => { now = f; }, _setPlatform: f => { platform = f || (() => process.platform); },
  _setUpdater: f => { loadUpdater = f; updater = null; }, _setStartLater: f => { startLater = f; }, _auto: auto, STALL_MS, BYE_MS, RETRY_MS, TRIES,
  _reset: () => { state.latest = null; state.url = null; state.exe = null; state.checkedAt = 0; state.error = ''; state.checks = 0;
    Object.assign(auto, { state: '', version: null, file: null, percent: 0, bytes: 0, error: '', at: 0, installing: false, tries: 0 }); } };
