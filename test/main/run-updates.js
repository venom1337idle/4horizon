// run-updates.js (lang-58): is a newer 4horizon out? GitHub's latest published release against this version; the Update button opens only this
// repository's release page; only the app's own window is answered; the report says what was found.
const electron = require('electron');
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + String(JSON.stringify(x)).slice(0, 400))); c ? pass++ : fail++; };
const opened = []; electron.shell = Object.assign(electron.shell || {}, { openExternal: u => { opened.push(u); return Promise.resolve(); } });
const U = require('./updates');
const answer = r => U._setFetch(() => (r instanceof Error ? Promise.reject(r) : Promise.resolve(r)));
(async () => {
  // ---- comparing versions
  ok('newer: 1.0.3 > 1.0.2, 1.1.0 > 1.0.9, 2.0.0 > 1.9.9, v1.0.10 > 1.0.9 (numbers, not text)', U.newer('1.0.3', '1.0.2') && U.newer('1.1.0', '1.0.9') && U.newer('2.0.0', '1.9.9') && U.newer('v1.0.10', '1.0.9'));
  ok('...not newer: the same, older, or not a version', !U.newer('1.0.2', '1.0.2') && !U.newer('1.0.1', '1.0.2') && !U.newer('banana', '1.0.0') && !U.newer('1.0.3', ''));
  const v = U.info().version;
  ok('this version is the app\u2019s own (here the stand-in\u2019s ' + v + ')', /^\d+\.\d+\.\d+$/.test(v));
  // ---- what GitHub answers
  U._reset(); answer({ tag_name: 'v9.9.9', html_url: 'https://github.com/venom1337idle/4horizon/releases/tag/v9.9.9', draft: false, prerelease: false });
  let i = await U.check();
  ok('a newer release (v9.9.9): available, with its version and its page', i.available === true && i.latest === '9.9.9' && i.url === 'https://github.com/venom1337idle/4horizon/releases/tag/v9.9.9' && i.error === null && i.checkedSec === 0, i);
  U._reset(); answer({ tag_name: 'v' + v, html_url: 'https://github.com/venom1337idle/4horizon/releases/tag/v' + v });
  i = await U.check();
  ok('the same version: up to date (no button)', i.available === false && i.latest === v, i);
  U._reset(); answer({ tag_name: 'v0.0.1' });
  ok('an older one: up to date', (await U.check()).available === false);
  U._reset(); answer({ tag_name: 'v9.9.9', draft: true });
  i = await U.check();
  ok('a draft or a pre-release is never offered', i.available === false && /no published release/.test(i.error) && (U._reset(), answer({ tag_name: 'v9.9.9', prerelease: true }), (await U.check()).available === false), i);
  U._reset(); answer(new Error('getaddrinfo ENOTFOUND api.github.com'));
  i = await U.check();
  ok('GitHub cannot be reached: nothing offered, the reason kept for the report, no crash', i.available === false && /ENOTFOUND/.test(i.error) && i.checks === 1, i);
  U._reset(); answer({ tag_name: 'v9.9.9', html_url: 'https://evil.example/download' });
  i = await U.check();
  ok('a page address that is not this repository\u2019s is never used: its releases page instead', i.available && i.url === 'https://github.com/venom1337idle/4horizon/releases/latest', i);
  U._reset(); answer({ tag_name: 'v9.9.9', html_url: 'https://github.com/venom1337idle/4horizon/releases/tag/v9.9.9" onerror="x' });
  ok('...nor one with quotes or spaces in it', (await U.check()).url === 'https://github.com/venom1337idle/4horizon/releases/latest');
  ok('the address asked is GitHub\u2019s latest release of venom1337idle/4horizon', U.API === 'https://api.github.com/repos/venom1337idle/4horizon/releases/latest');
  // ---- opening the page
  U._setPlatform(() => 'win32');
  U._reset(); answer({ tag_name: 'v9.9.9', html_url: 'https://github.com/venom1337idle/4horizon/releases/tag/v9.9.9' }); await U.check();
  let r = U.open();
  ok('Update pressed (no installer in the answer): the release page opens in the browser, and only it', r.ok === true && r.installer === false && opened[opened.length - 1] === 'https://github.com/venom1337idle/4horizon/releases/tag/v9.9.9' && U.info().installer === false && U.info().installerFound === false, [r, opened]);
  // ---- the "i" after the version: the page of the version in use
  { const P = 'https://github.com/venom1337idle/4horizon/releases/', last = () => opened[opened.length - 1], n = opened.length, pg = await U.openPage();
    ok('the "i" after the version: the page of the version in use opens in the browser, also when a newer one is out', pg.ok === true && opened.length === n + 1 && last() === P + 'tag/v' + v, [pg, last()]);
    U._reset(); await U.openPage(); const quiet = last(); answer({ tag_name: 'v' + v }); await U.check(); await U.openPage(); const same = last(); U._reset(); answer({ tag_name: 'v0.0.1' }); await U.check(); await U.openPage();
    ok('...also before GitHub answered, and when it is the latest; a version that is not released yet has no page: the list of releases', quiet === P + 'tag/v' + v && same === quiet && last() === P, [quiet, same, last()]);
    const was = electron.shell.openExternal; electron.shell.openExternal = () => Promise.reject(new Error('no browser')); const bad = await U.openPage(); electron.shell.openExternal = was;
    ok('...the browser cannot be opened: said so, no crash', bad.ok === false && /no browser/.test(bad.reason), bad);
    U._reset(); answer({ tag_name: 'v9.9.9', html_url: P + 'tag/v9.9.9' }); await U.check(); }
  // ---- lang-73: the installer's own link (Windows): the page, then the installer
  const EXE = 'https://github.com/venom1337idle/4horizon/releases/download/v9.9.9/4horizon-Setup-9.9.9.exe', PG = 'https://github.com/venom1337idle/4horizon/releases/tag/v9.9.9';
  const REL = assets => ({ tag_name: 'v9.9.9', html_url: PG, assets: assets });
  const GOOD = [{ name: '4horizon-Setup-9.9.9.exe.blockmap', browser_download_url: EXE + '.blockmap' }, { name: 'latest.yml', browser_download_url: 'https://github.com/venom1337idle/4horizon/releases/download/v9.9.9/latest.yml' }, { name: '4horizon-Setup-9.9.9.exe', browser_download_url: EXE }];
  U._reset(); answer(REL(GOOD)); await U.check(); let n0 = opened.length; r = U.open();
  ok('with the installer in the answer (among the blockmap and latest.yml): Update opens the page, THEN the installer link (the browser downloads it)', r.ok === true && r.installer === true && opened.length === n0 + 2 && opened[n0] === PG && opened[n0 + 1] === EXE && U.info().installer === true && U.info().installerFound === true, [r, opened.slice(n0)]);
  ok('installerOf: only the asset named exactly "4horizon-Setup-<version>.exe"', U.installerOf(REL(GOOD), '9.9.9') === EXE && U.installerOf(REL(GOOD), '9.9.8') === null && U.installerOf(REL([{ name: '4horizon-Setup-9.9.9.exe.blockmap', browser_download_url: EXE + '.blockmap' }]), '9.9.9') === null && U.installerOf(REL([{ name: '4horizon-setup-9.9.9.EXE', browser_download_url: EXE }]), '9.9.9') === null);
  ok('...and only from this repository\u2019s releases/download/ address (another site, another repository, a page address, odd characters: never)', [
    'https://evil.example/4horizon-Setup-9.9.9.exe', 'https://github.com/someone/4horizon/releases/download/v9.9.9/4horizon-Setup-9.9.9.exe', 'https://github.com/venom1337idle/4horizon/releases/tag/v9.9.9/4horizon-Setup-9.9.9.exe',
    'https://github.com/venom1337idle/4horizon/releases/download/v9.9.9/4horizon-Setup-9.9.9.exe"', 'https://github.com/venom1337idle/4horizon/releases/download/v9.9.9/x/../4horizon-Setup-9.9.9.exe', 42, null
  ].every(u => U.installerOf(REL([{ name: '4horizon-Setup-9.9.9.exe', browser_download_url: u }]), '9.9.9') === null) && U.installerOf(REL([{ name: '4horizon-Setup-9.9.9.exe', browser_download_url: 'https://github.com/venom1337idle/4horizon/releases/download/v9.9.9/other.exe' }]), '9.9.9') === null && U.installerOf(REL('nope'), '9.9.9') === null && U.installerOf(REL(null), '9.9.9') === null);
  U._setPlatform(() => 'darwin'); U._reset(); answer(REL(GOOD)); await U.check(); n0 = opened.length; r = U.open();
  ok('on a Mac the page only, even with the installer found: there is no installer for it', r.ok === true && r.installer === false && opened.length === n0 + 1 && opened[n0] === PG && U.info().installer === false && U.info().installerFound === true, [r, opened.slice(n0)]);
  // ---- Linux: the AppImage of the release, the same way as the Windows installer
  const APPIMAGE = 'https://github.com/venom1337idle/4horizon/releases/download/v9.9.9/4horizon-9.9.9.AppImage';
  const BOTH = GOOD.concat([{ name: 'latest-linux.yml', browser_download_url: 'https://github.com/venom1337idle/4horizon/releases/download/v9.9.9/latest-linux.yml' }, { name: '4horizon-9.9.9.AppImage', browser_download_url: APPIMAGE }]);
  U._setPlatform(() => 'linux'); U._reset(); answer(REL(GOOD)); await U.check(); n0 = opened.length; r = U.open();
  ok('Linux, a release with the Windows installer only: the page only (the .exe is never offered on Linux)', r.ok === true && r.installer === false && opened.length === n0 + 1 && opened[n0] === PG && U.info().installerFound === false, [r, opened.slice(n0)]);
  U._reset(); answer(REL(BOTH)); await U.check(); n0 = opened.length; r = U.open();
  ok('Linux, a release with the AppImage: Update opens the page, THEN the AppImage link (the browser downloads it)', r.ok === true && r.installer === true && opened.length === n0 + 2 && opened[n0] === PG && opened[n0 + 1] === APPIMAGE && U.info().installer === true, [r, opened.slice(n0)]);
  ok('installerOf on Linux: only the asset named exactly "4horizon-<version>.AppImage", from this repository only', U.installerOf(REL(BOTH), '9.9.9') === APPIMAGE && U.installerOf(REL(BOTH), '9.9.8') === null && U.installerOf(REL([{ name: '4horizon-9.9.9.appimage', browser_download_url: APPIMAGE }]), '9.9.9') === null && U.installerOf(REL([{ name: '4horizon-9.9.9.AppImage', browser_download_url: 'https://github.com/someone/4horizon/releases/download/v9.9.9/4horizon-9.9.9.AppImage' }]), '9.9.9') === null);
  U._setPlatform(() => 'win32');
  ok('...and Windows still takes the .exe from the same release, never the AppImage', U.installerOf(REL(BOTH), '9.9.9') === EXE);
  U._setPlatform(() => 'win32');
  const realOpen = electron.shell.openExternal; let calls = 0; electron.shell.openExternal = u => { calls++; if (calls === 2) throw new Error('no browser'); opened.push(u); return Promise.resolve(); };
  U._reset(); answer(REL(GOOD)); await U.check(); r = U.open(); electron.shell.openExternal = realOpen;
  ok('if the second opening (the installer) fails, the page still counts as opened, without the installer', r.ok === true && r.installer === false, r);
  U._reset(); answer({ tag_name: 'v0.0.1' }); await U.check(); const before = opened.length;
  r = U.open();
  ok('...with no newer version, nothing opens', r.ok === false && opened.length === before, r);
  // ---- lang-91: the installed app downloads the new version by itself, and the button restarts it (electron-updater is played by a stand-in here)
  const EE = require('events'), os = require('os'), path = require('path'), fs = require('fs');
  const wait = ms => new Promise(r => setTimeout(r, ms || 10));
  const dl = path.join(os.tmpdir(), 'hg-update-' + process.pid + '.exe'); fs.writeFileSync(dl, 'x');
  let up, made = 0, throwOnLoad = null;
  const mk = () => { made++; if (throwOnLoad) throw throwOnLoad; up = new EE(); up.asked = 0; up.quits = []; up.answer = () => Promise.resolve({ isUpdateAvailable: true, downloadPromise: new Promise(() => {}) }); up.checkForUpdates = () => { up.asked++; return up.answer(); }; up.quitAndInstall = (s, f) => { up.quits.push([s, f]); if (up.onQuit) up.onQuit(); }; return up; };
  const fresh = (plat, packaged) => { U._setPlatform(() => plat); electron.app.isPackaged = packaged; U._reset(); U._setUpdater(mk); made = 0; answer(REL(GOOD)); };
  const told = []; const all0 = electron.BrowserWindow.getAllWindows; electron.BrowserWindow.getAllWindows = () => [{ isDestroyed: () => false, webContents: { isDestroyed: () => false, send: c => told.push(c) } }];
  fresh('win32', false); await U.check(); n0 = opened.length; r = U.open();
  ok('from the source (npm start): electron-updater is not even loaded, the button is the one of before', made === 0 && U.info().auto.can === false && !U.info().downloading && U.info().ready === null && r.ok && !r.restarting && opened.length === n0 + 2, [made, U.info(), r]);
  fresh('darwin', true); await U.check();
  ok('...nor on a Mac', made === 0 && U.info().available === true && U.info().auto.can === false);
  fresh('win32', true); answer({ tag_name: 'v' + v }); await U.check();
  ok('installed, up to date: nothing is loaded or downloaded', made === 0 && U.info().auto.state === '');
  fresh('win32', true); await U.check(); i = U.info();
  ok('installed, a newer version: it is downloaded at once, without a press (the button waits)', made === 1 && up.asked === 1 && i.available === true && i.downloading === true && i.ready === null, i);
  ok('...set up to take only published, newer versions, and to install it when the app is quit (Windows)', up.autoDownload === true && up.autoInstallOnAppQuit === true && up.allowPrerelease === false && up.allowDowngrade === false && up.disableWebInstaller === true && up.logger === null);
  up.emit('download-progress', { percent: 42.4, total: 12345678 }); i = U.info();
  ok('...how far it is, for the report', i.auto.percent === 42 && i.auto.mb === 12.3, i.auto);
  await U.check(); ok('...checked again while it downloads: not started twice', up.asked === 1, up.asked);
  told.length = 0; up.emit('update-downloaded', { version: '9.9.9', downloadedFile: dl }); i = U.info();
  ok('downloaded: ready, and the window is told at once', i.ready === '9.9.9' && i.downloading === false && told.join() === 'update:changed' && up.quits.length === 0, [i, told]);
  await U.check(); ok('...the next checks do not download it again, and the app never restarts by itself', up.asked === 1 && U.info().ready === '9.9.9' && up.quits.length === 0);
  n0 = opened.length; r = U.open(); const r2 = U.open();
  ok('"Restart to update" pressed: no page opens; pressed twice: still one', r.ok && r.restarting === true && r2.restarting === true && opened.length === n0 && up.quits.length === 0, [r, r2]);
  await wait(U.BYE_MS + 150);
  ok('...a moment later (the message is seen) the app closes, installs without questions and opens again', JSON.stringify(up.quits) === '[[true,true]]', up.quits);
  // a second, newer release while one is ready
  fresh('win32', true); await U.check(); up.emit('update-downloaded', { version: '9.9.9', downloadedFile: dl });
  answer({ tag_name: 'v9.9.10', html_url: PG }); await U.check();
  ok('a still newer release while one is ready: that one is downloaded instead', up.asked === 2 && U.info().ready === null && U.info().downloading === true, U.info());
  up.emit('update-downloaded', { version: '0.0.1', downloadedFile: dl });
  ok('...a file that is not newer than this version is never offered', U.info().ready === null);
  // when it cannot be downloaded: the button of before
  fresh('win32', true); await U.check(); told.length = 0; up.emit('error', Object.assign(new Error('Cannot find latest.yml in https://github.com/x/y (C:\\Users\\somebody\\AppData\\x)'), { code: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND' }));
  i = U.info(); n0 = opened.length; r = U.open();
  ok('the download fails: the button is the one of before (page and installer), and the window is told', i.auto.state === 'failed' && !i.downloading && i.ready === null && told.length === 1 && r.ok && !r.restarting && opened.length === n0 + 2, [i, r]);
  ok('...the reason is kept for the report, without addresses or folders of this computer', /^ERR_UPDATER_CHANNEL_FILE_NOT_FOUND/.test(i.auto.error) && !/somebody|https?:|Users/.test(i.auto.error), i.auto.error);
  let C = Date.now(); U._setNow(() => C); const breaks = () => up.emit('error', new Error('no connection'));
  await U.check(); C += 10 * 60e3; await U.check(); ok('...the window comes back 10 minutes later: not downloaded again yet', up.asked === 1, up.asked);
  C += 50 * 60e3; await U.check(); ok('...an hour later it is tried again', up.asked === 2 && U.info().downloading === true, up.asked);
  breaks(); C += 3600e3; await U.check(); breaks(); for (let k = 0; k < 5; k++) { C += 3600e3; await U.check(); }
  ok('...three times at most for one version (each may be the whole file): then only the button of before', up.asked === 3 && U.info().auto.state === 'failed' && U.info().available === true && U.info().downloading === false, up.asked);
  answer({ tag_name: 'v9.9.10', html_url: PG }); await U.check(); ok('...a newer release starts again from the first try', up.asked === 4 && U.info().downloading === true, up.asked); U._setNow(() => Date.now());
  fresh('win32', true); throwOnLoad = new Error('Cannot find module'); await U.check(); throwOnLoad = null;
  ok('...also when the updater itself cannot be loaded: no crash', U.info().auto.state === 'failed' && U.info().available === true, U.info());
  fresh('win32', true); U._setUpdater(() => { mk(); up.answer = () => Promise.reject(new Error('offline')); return up; }); await U.check(); await wait();
  ok('...or when its check is refused', U.info().auto.state === 'failed' && U.info().auto.error === 'offline', U.info().auto);
  fresh('win32', true); U._setUpdater(() => { mk(); up.answer = () => Promise.resolve({ isUpdateAvailable: false }); return up; }); await U.check(); await wait();
  ok('...or when latest.yml names no newer version', U.info().auto.state === 'failed');
  fresh('win32', true); let T = 2e12; U._setNow(() => T); await U.check(); T += U.STALL_MS + 1;
  ok('a download that stands still for 10 minutes: the button of before shows', U.info().downloading === false && U.info().auto.state === 'downloading' && U.info().available === true, U.info());
  up.emit('update-downloaded', { version: '9.9.9', downloadedFile: dl });
  ok('...if it does arrive after all, it is used', U.info().ready === '9.9.9'); U._setNow(() => Date.now());
  fresh('win32', true); await U.check(); up.emit('update-downloaded', { version: '9.9.9', downloadedFile: dl + '.gone' }); n0 = opened.length; r = U.open(); await wait(U.BYE_MS + 100);
  ok('the downloaded file is gone (an antivirus took it): the app does not close, the page opens', !r.restarting && r.ok && opened.length === n0 + 2 && up.quits.length === 0 && U.info().auto.state === 'failed', [r, U.info().auto]);
  fresh('win32', true); await U.check(); up.emit('update-downloaded', { version: '9.9.9', downloadedFile: dl }); up.quitAndInstall = () => { throw new Error('no'); }; U.open(); await wait(U.BYE_MS + 100);
  ok('...the installer cannot be started: the button of before', U.info().auto.state === 'failed' && !U.info().ready);
  // Linux: only an AppImage in a folder that can be written; the new one is opened after this copy has closed
  const APP0 = process.env.APPIMAGE; delete process.env.APPIMAGE;
  fresh('linux', true); answer(REL(BOTH)); await U.check(); ok('Linux, not an AppImage: nothing is downloaded by the app', made === 0 && U.info().auto.can === false);
  process.env.APPIMAGE = path.join(os.tmpdir(), 'no-such-folder-' + process.pid, '4horizon-1.0.0.AppImage');
  fresh('linux', true); answer(REL(BOTH)); await U.check(); ok('...nor an AppImage in a folder that cannot be written', made === 0 && U.info().auto.can === false);
  const oldImg = path.join(os.tmpdir(), '4horizon-1.0.0.AppImage'), newImg = path.join(os.tmpdir(), '4horizon-9.9.9.AppImage'); process.env.APPIMAGE = oldImg;
  const later = []; U._setStartLater(f => later.push(f));
  fresh('linux', true); answer(REL(BOTH)); await U.check(); ok('...an AppImage: downloaded; not installed when the app quits (only by the press)', made === 1 && up.autoInstallOnAppQuit === false && U.info().downloading === true);
  up.emit('update-downloaded', { version: '9.9.9', downloadedFile: dl }); up.onQuit = () => up.emit('appimage-filename-updated', newImg); r = U.open(); await wait(U.BYE_MS + 150);
  ok('...pressed: the file is replaced, and the NEW AppImage is opened once this copy has closed (two copies never run together)', r.restarting === true && JSON.stringify(up.quits) === '[[true,false]]' && later.join() === newImg, [up.quits, later]);
  later.length = 0; fresh('linux', true); answer(REL(BOTH)); await U.check(); up.emit('update-downloaded', { version: '9.9.9', downloadedFile: dl }); U.open(); await wait(U.BYE_MS + 150);
  ok('...an AppImage that was renamed keeps its name', later.join() === oldImg, later);
  later.length = 0; fresh('linux', true); answer(REL(BOTH)); await U.check(); up.emit('update-downloaded', { version: '9.9.9', downloadedFile: dl }); up.onQuit = () => up.emit('error', new Error('EACCES')); U.open(); await wait(U.BYE_MS + 150);
  ok('...the file cannot be replaced: nothing is opened, the button of before', later.length === 0 && U.info().auto.state === 'failed', [later, U.info().auto]);
  if (APP0 === undefined) delete process.env.APPIMAGE; else process.env.APPIMAGE = APP0;
  fs.unlinkSync(dl); electron.app.isPackaged = false; electron.BrowserWindow.getAllWindows = all0; U._setUpdater(() => { throw new Error('not in the tests below'); }); U._setPlatform(() => 'win32'); U._reset();
  // ---- only the app's own window
  U.init();
  const H = electron._handlers, WIN = { sender: electron._WINDOW }, PANEL = { sender: { id: 'panel' } };
  ok('update:get, update:open and update:page answer the app window, never a game panel', H['update:get'](WIN) && H['update:get'](WIN).version === v && H['update:get'](PANEL) === null && H['update:open'](PANEL) === null && H['update:page'](PANEL) === null && (await H['update:page'](WIN)).ok === true);
  // ---- lang-72: the window is told at once; every hour; again when the window comes back (at most once every 10 minutes)
  const sent = [], dead = [], mkWin = (gone, list) => ({ isDestroyed: () => gone, webContents: { isDestroyed: () => false, send: c => list.push(c) } });
  const oldAll = electron.BrowserWindow.getAllWindows; electron.BrowserWindow.getAllWindows = () => [mkWin(false, sent), mkWin(true, dead)];
  let t = 1e12; U._setNow(() => t);
  U._reset(); answer({ tag_name: 'v9.9.9', html_url: 'https://github.com/venom1337idle/4horizon/releases/tag/v9.9.9' }); await U.check();
  ok('GitHub answered: the window is told at once ("update:changed"), a closed window is not', sent.length === 1 && sent[0] === 'update:changed' && dead.length === 0, [sent, dead]);
  U._reset(); answer(new Error('offline')); await U.check();
  ok('...also when the check failed (the window reads what is known)', sent.length === 2);
  ok('checked every hour (was every 6 hours), again at least 10 minutes apart', U.EVERY_MS === 3600e3 && U.AGAIN_MS === 600e3, [U.EVERY_MS, U.AGAIN_MS]);
  const focus = (electron._app['browser-window-focus'] || [])[0];
  ok('the app listens for its window coming back (focused, or shown from the tray)', typeof focus === 'function');
  U._reset(); let asked = 0; U._setFetch(() => { asked++; return Promise.resolve({ tag_name: 'v9.9.9' }); });
  focus(); await new Promise(r => setTimeout(r, 20));
  ok('...before the first check (20 s after the start): GitHub is not asked', asked === 0, asked);
  await U.check(); asked = 0; t += 5 * 60e3; focus(); await new Promise(r => setTimeout(r, 20));
  ok('...5 minutes after a check: not asked again', asked === 0, asked);
  t += 6 * 60e3; focus(); focus(); await new Promise(r => setTimeout(r, 20));
  ok('...11 minutes after: asked once (twice focused at once: still once)', asked === 1, asked);
  let hold; U._setFetch(() => { asked++; return new Promise(r => { hold = r; }); });
  t += 11 * 60e3; asked = 0; focus(); t += 11 * 60e3; focus(); hold({ tag_name: 'v9.9.9' }); await new Promise(r => setTimeout(r, 20));
  ok('...never two questions at the same time', asked === 1, asked);
  electron.BrowserWindow.getAllWindows = oldAll; U._setNow(() => Date.now());
  // ---- the report
  const D = require('./diag-core');
  const rep = o => D.analyse({ main: { meta: {}, updates: o }, ui: {} }).report;
  ok('report: UPDATES, this version and the latest, "a NEWER version is out" when there is one', /UPDATES \(GitHub is asked for the latest release shortly after the start, every hour, and when the window comes back\)\n  this version 1\.0\.2 · latest release 1\.0\.3 · a NEWER version is out \(the Update button shows\) · checked 5 s ago/.test(rep({ version: '1.0.2', latest: '1.0.3', available: true, checkedSec: 5 })));
  ok('...up to date; not checked yet; a failed check with its reason', /latest release 1\.0\.2 · up to date/.test(rep({ version: '1.0.2', latest: '1.0.2', available: false, checkedSec: 60 })) && /latest release not known yet · up to date · checked not yet/.test(rep({ version: '1.0.2', latest: null, available: false, checkedSec: null })) && /last check failed: no answer in 10 s/.test(rep({ version: '1.0.2', latest: null, available: false, checkedSec: 30, error: 'no answer in 10 s' })));
  ok('an older app without updates.js: no UPDATES section', rep(undefined).indexOf('UPDATES') < 0);
  ok('report (lang-73): "installer link: found · the Update button also downloads it" (Windows), "not used here (not Windows or Linux)", "not found · the Update button opens the page only"; nothing before the first answer',
    /installer link: found · the Update button also downloads it/.test(rep({ version: '1.0.2', latest: '1.0.3', available: true, checkedSec: 5, installer: true, installerFound: true })) &&
    /installer link: found · not used here \(not Windows or Linux\)/.test(rep({ version: '1.0.2', latest: '1.0.3', available: true, checkedSec: 5, installer: false, installerFound: true })) &&
    /installer link: not found · the Update button opens the page only/.test(rep({ version: '1.0.2', latest: '1.0.3', available: true, checkedSec: 5, installer: false, installerFound: false })) &&
    !/installer link/.test(rep({ version: '1.0.2', latest: null, available: false, checkedSec: null, installer: false, installerFound: false })) && !/installer link/.test(rep({ version: '1.0.2', latest: '1.0.2', available: false, checkedSec: 5 })));
  const au = (o, d) => rep({ version: '1.0.2', latest: '1.0.3', available: true, checkedSec: 5, downloading: d === true, auto: Object.assign({ can: true, state: '', percent: 0, mb: 0, error: null }, o) });
  ok('report (lang-91): what the app downloaded: ready, how far, stopped, failed with its reason, not here, nothing',
    /downloaded by the app: ready \(12\.3 MB\), the button says "Restart to update"/.test(au({ state: 'ready', mb: 12.3 })) && /downloaded by the app: 42% \(12\.3 MB\)/.test(au({ state: 'downloading', percent: 42, mb: 12.3 }, true)) && /downloaded by the app: STOPPED at 42%/.test(au({ state: 'downloading', percent: 42 })) &&
    /downloaded by the app: FAILED: offline \(the button opens the page\)/.test(au({ state: 'failed', error: 'offline' })) && /downloaded by the app: not here/.test(au({ can: false })) && /downloaded by the app: nothing to download/.test(au({})) && !/downloaded by the app/.test(rep({ version: '1.0.2', latest: '1.0.3', available: true, checkedSec: 5 })));
  const dsrc = require('fs').readFileSync('diag.js', 'utf8');
  ok('diag.js starts it and its self-check knows it (and the bridge in preload.js)', /require\('\.\/updates'\)\.init\(\)/.test(dsrc) && /\['updates\.js', 'checks GitHub/.test(dsrc) && /\['preload\.js', 'update button bridge', 'updateGet'\]/.test(dsrc) && /updateGet: \(\) => ipcRenderer\.invoke\('update:get'\)/.test(require('fs').readFileSync('preload.js', 'utf8')));
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAILED ' + e.message + '\n' + e.stack); process.exit(1); });
