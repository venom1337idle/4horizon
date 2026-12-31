// run-update-ui.js (lang-58): the version of the app in the top bar, the Update button (only when a newer release is out), and Accounts moved
// from the top bar into Settings, under Game panels.
const { chromium } = require('./pw');
const { open, feedAll } = require('./scen');
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + String(JSON.stringify(x)).slice(0, 500))); c ? pass++ : fail++; };
const STUB = (avail, installer) => `window.__up = { avail: ${avail}, installer: ${!!installer}, opened: 0 };
  __bridgeObject.updateGet = async () => ({ version: '1.0.2', latest: window.__up.avail ? '1.0.3' : '1.0.2', available: window.__up.avail, installer: window.__up.installer, installerFound: window.__up.installer, url: 'https://github.com/venom1337idle/4horizon/releases/tag/v1.0.3' });
  __bridgeObject.updateOpen = async () => { window.__up.opened++; return { ok: true, installer: window.__up.installer }; };
  __bridgeObject.updatePage = async () => { window.__up.pages = (window.__up.pages || 0) + 1; return { ok: !window.__up.noPage }; };
  __bridgeObject.accountsGet = async () => ({ encryption: true, autoLogin: false, rows: [1, 2, 3, 4].map(n => ({ n, name: 'trainer' + n, user: 'u' + n, hasPassword: true })) });`;
const bar = p => p.evaluate(() => ({ ids: Array.from(document.querySelectorAll('#bar > button, #bar > span[id]')).map(x => x.id), ver: document.getElementById('appVer').textContent, upShown: getComputedStyle(document.getElementById('btnUpdate')).display !== 'none', upTitle: document.getElementById('btnUpdate').title, accInBar: !!document.querySelector('#bar #btnAccounts') }));

(async () => {
  const b = await chromium.launch();
  // ---- up to date
  let p = await open(b, { extraInit: STUB(false) }); await p.waitForTimeout(400);
  let s = await bar(p);
  ok('the top bar shows the version of the app ("v1.0.2") where Accounts was, before Settings', s.ver === 'v1.0.2' && !s.accInBar && s.ids.indexOf('appVer') === s.ids.indexOf('btnSettings') - 3 && s.ids.indexOf('btnVer') === s.ids.indexOf('btnSettings') - 2 && s.ids.indexOf('btnUpdate') === s.ids.indexOf('btnSettings') - 1, s);
  // the "i" at the right of the version (owner, 2026-12-30): the page of this version on GitHub
  const verI = q => q.evaluate(() => { const e = document.getElementById('btnVer'), c = getComputedStyle(e), r = e.getBoundingClientRect(), v = document.getElementById('appVer').getBoundingClientRect(), s = document.getElementById('btnSettings').getBoundingClientRect(), k = getComputedStyle(document.getElementById('lvInfo')); return { shown: c.display !== 'none' && r.width > 0, tip: e.title || e.dataset.tip || '', name: e.getAttribute('aria-label'), w: r.width, h: r.height, gap: Math.round(r.left - v.right), before: r.right < s.left, mid: Math.abs((r.top + r.bottom) / 2 - (v.top + v.bottom) / 2), top: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e || e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)), same: ['borderTopWidth', 'borderTopColor', 'borderTopLeftRadius', 'color', 'fontFamily', 'fontSize', 'fontStyle', 'fontWeight'].every(x => c[x] === k[x]) }; });
  { const a = await verI(p); ok('an "i" at the right of the version, round and like the one of Leveling, with what it does as its tooltip', a.shown && a.w === 16 && a.h === 16 && a.gap >= 0 && a.gap <= 8 && a.before && a.mid <= 1.5 && a.top && a.same && a.name === "See what's new in this version: opens its page on GitHub" && (a.tip === a.name || a.tip === ''), a);
    await p.click('#btnVer'); await p.waitForTimeout(150); const one = await p.evaluate(() => [window.__up.pages, window.__up.opened, document.getElementById('toast').textContent]); await p.evaluate(() => { window.__up.noPage = true; }); await p.focus('#btnVer'); await p.keyboard.press('Enter'); await p.waitForTimeout(150); const two = await p.evaluate(() => [window.__up.pages, window.__up.opened, document.getElementById('toast').textContent]); await p.evaluate(() => { window.__up.noPage = false; });
    ok('...pressed (mouse or keyboard): the main process opens the page, once, never the update; a message only when it could not', one[0] === 1 && one[1] === 0 && !/could not/.test(one[2]) && two[0] === 2 && two[1] === 0 && two[2] === 'The page of this version could not be opened.', [one, two]); }
  ok('...no Update button while this is the latest version', !s.upShown, s);
  // Accounts in Settings, under Game panels
  await p.click('#btnSettings'); await p.waitForTimeout(250);
  const rows = await p.evaluate(() => Array.from(document.querySelectorAll('#cGame .srow b')).map(x => x.textContent));
  ok('Settings (lang-74): "Open accounts" is in the Game & accounts card, under Game panels and Language (its name "Accounts" is the tooltip)', rows.join() === 'Game panels,Language,Accounts,Settings backup' && (await p.evaluate(() => document.getElementById('btnAccounts').closest('.srow').querySelector('b').textContent === 'Accounts' && document.getElementById('btnAccounts').textContent.trim() === 'Open accounts' && !!document.getElementById('btnAccounts').closest('#cGame'))), rows);
  await p.click('#btnAccounts'); await p.waitForTimeout(300);
  const st = await p.evaluate(() => ({ acc: !document.getElementById('modal').classList.contains('hidden'), set: !document.getElementById('settingsModal').classList.contains('hidden'), rows: document.querySelectorAll('#arows .arow').length }));
  ok('"Open accounts": the Accounts window opens (Settings steps aside)', st.acc && !st.set && st.rows === 4, st);
  await p.click('#aCancel'); await p.waitForTimeout(250);
  ok('...closing it brings Settings back, where you were', await p.evaluate(() => document.getElementById('modal').classList.contains('hidden') && !document.getElementById('settingsModal').classList.contains('hidden')));
  await p.click('#btnAccounts'); await p.waitForTimeout(250); await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  ok('...also with Escape', await p.evaluate(() => document.getElementById('modal').classList.contains('hidden') && !document.getElementById('settingsModal').classList.contains('hidden')));
  ok('no JavaScript errors', p.errors.length === 0, p.errors);
  await p.context().close();
  // ---- a newer version is out
  p = await open(b, { extraInit: STUB(true) }); await p.waitForTimeout(400);
  s = await bar(p);
  ok('a newer version is out: the Update button shows next to the version, and says which version', s.upShown && s.ver === 'v1.0.2' && /^Version 1\.0\.3 is out: opens its page, to download the new installer$/.test(s.upTitle), s);
  await p.click('#btnUpdate'); await p.waitForTimeout(300);
  const toastT = await p.evaluate(() => document.getElementById('toast').textContent);
  ok('...pressed: the page of the new version is opened (by the main process), and a message says what to do', (await p.evaluate(() => window.__up.opened)) === 1 && /download the installer there and run it/.test(toastT), toastT);
  const look = await p.evaluate(() => { const u = getComputedStyle(document.getElementById('btnUpdate')), other = getComputedStyle(document.getElementById('btnSettings')).color, v = document.getElementById('appVer').getBoundingClientRect(), bb = document.getElementById('btnUpdate').getBoundingClientRect(), se = document.getElementById('btnSettings').getBoundingClientRect(); return { color: u.color, other: other, vy: Math.round(v.top + v.height / 2), by: Math.round(bb.top + bb.height / 2), sy: Math.round(se.top + se.height / 2), order: v.right <= bb.left + 1 && bb.right <= se.left + 1 }; });
  ok('...it stands out (gold), on one line with the version and Settings', (c => c && c[0] > 200 && c[1] > 170 && c[2] < 140)((look.color.match(/\d+/g) || []).map(Number)) && look.color !== look.other && Math.abs(look.vy - look.by) <= 2 && Math.abs(look.by - look.sy) <= 2 && look.order, look);
  // it shows up later too (checked again when the window gets the focus)
  await p.evaluate(() => { window.__up.avail = false; window.dispatchEvent(new Event('focus')); }); await p.waitForTimeout(300);
  ok('when the app is up to date again (after updating), the button goes away', !(await bar(p)).upShown);
  ok('no JavaScript errors (update)', p.errors.length === 0, p.errors);
  await p.context().close();
  // ---- lang-73: on Windows the press also starts the installer's download: the tooltip and the message say so
  p = await open(b, { extraInit: STUB(true, true) }); await p.waitForTimeout(400); s = await bar(p);
  ok('with the installer link (Windows): the tooltip "Version 1.0.3 is out: opens its page and downloads the new installer"', s.upShown && s.upTitle === 'Version 1.0.3 is out: opens its page and downloads the new installer', s.upTitle);
  await p.click('#btnUpdate'); await p.waitForTimeout(300);
  const toastI = await p.evaluate(() => document.getElementById('toast').textContent);
  ok('...pressed: "The page of the new version opens in your browser and the installer is downloading there: run it when it is done."', (await p.evaluate(() => window.__up.opened)) === 1 && toastI === 'The page of the new version opens in your browser and the installer is downloading there: run it when it is done.', toastI);
  ok('no JavaScript errors (installer)', p.errors.length === 0, p.errors);
  await p.context().close();
  p = await open(b, { extraInit: STUB(true, true), lang: 'pt-BR' }); await p.waitForTimeout(400); s = await bar(p);
  await p.click('#btnUpdate'); await p.waitForTimeout(300);
  const toastP = await p.evaluate(() => document.getElementById('toast').textContent);
  ok('...in Portuguese: "A versão 1.0.3 saiu: abre a página dela e baixa o instalador novo" and "...o instalador está baixando lá: abra quando terminar."', s.upTitle === 'A versão 1.0.3 saiu: abre a página dela e baixa o instalador novo' && toastP === 'A página da versão nova abre no seu navegador e o instalador está baixando lá: abra quando terminar.', [s.upTitle, toastP]);
  await p.context().close();
  // ---- lang-91: the app downloads the new version by itself; the button comes when it is ready, and restarts the app
  const AUTO = (o, lang) => STUB(true, true) + `
  Object.assign(window.__up, { downloading: false, ready: null, r: { ok: true, restarting: true } }, ${JSON.stringify(o)});
  { const g = __bridgeObject.updateGet; __bridgeObject.updateGet = async () => Object.assign(await g(), { downloading: window.__up.downloading, ready: window.__up.ready }); }
  __bridgeObject.updateOpen = async () => { window.__up.opened++; return window.__up.r; };
  __bridgeObject.onUpdate = cb => { window.__up.cb = cb; };`;
  const label = q => q.evaluate(() => Array.from(document.querySelectorAll('#btnUpdate .bl')).filter(x => getComputedStyle(x).display !== 'none').map(x => x.textContent).join('|'));
  p = await open(b, { extraInit: AUTO({ downloading: true }), w: 1600, h: 900 }); await p.waitForTimeout(400);
  ok('lang-91: while the app downloads the new version there is no button (nothing to press yet)', !(await bar(p)).upShown);
  await p.evaluate(() => { window.__up.downloading = false; window.__up.ready = '1.0.3'; window.__up.cb(); }); await p.waitForTimeout(300); s = await bar(p);
  ok('...ready: "Restart to update" shows at once, and says what it does', s.upShown && (await label(p)) === 'Restart to update' && s.upTitle === 'Version 1.0.3 is ready: 4horizon closes, installs it and opens again', [await label(p), s.upTitle]);
  await p.click('#btnUpdate'); await p.waitForTimeout(300);
  const toastR = await p.evaluate(() => document.getElementById('toast').textContent);
  ok('...pressed: the main process is asked once, and a message says that the app closes and opens again', (await p.evaluate(() => window.__up.opened)) === 1 && toastR === 'Installing the new version: 4horizon closes and opens again in a moment.', toastR);
  await p.evaluate(() => { window.__up.ready = null; window.__up.cb(); }); await p.waitForTimeout(300); s = await bar(p);
  ok('...the download failed: the button of before, "Update"', s.upShown && (await label(p)) === 'Update' && /opens its page and downloads/.test(s.upTitle), [await label(p), s.upTitle]);
  ok('no JavaScript errors (restart to update)', p.errors.length === 0, p.errors);
  await p.context().close();
  p = await open(b, { extraInit: AUTO({ ready: '1.0.3' }), lang: 'pt-BR', w: 1600, h: 900 }); await p.waitForTimeout(400); s = await bar(p); await p.click('#btnUpdate'); await p.waitForTimeout(300);
  ok('...in Portuguese: "Reiniciar para atualizar"', (await label(p)) === 'Reiniciar para atualizar' && s.upTitle === 'A versão 1.0.3 está pronta: o 4horizon fecha, instala e abre de novo' && (await p.evaluate(() => document.getElementById('toast').textContent)) === 'Instalando a versão nova: o 4horizon fecha e abre de novo em instantes.', [await label(p), s.upTitle]);
  await p.context().close();
  // ---- an app without the bridge (older main process): no version, no button, no error
  p = await open(b, {}); await p.waitForTimeout(400); s = await bar(p);
  ok('without the update bridge: no version text, no "i", no button, no error', s.ver === '' && !s.upShown && !(await verI(p)).shown && p.errors.length === 0, s);
  await p.context().close();
  // ---- Portuguese
  p = await open(b, { extraInit: STUB(true), lang: 'pt-BR' }); await p.waitForTimeout(400);
  s = await bar(p);
  await p.click('#btnSettings'); await p.waitForTimeout(250);
  const pt = await p.evaluate(() => ({ up: document.querySelector('#btnUpdate .bl').textContent, acc: document.getElementById('btnAccounts').closest('.srow').querySelector('b').textContent, btn: document.getElementById('btnAccounts').textContent.trim() }));
  ok('in Portuguese: the "i" says "Veja as novidades desta versão: abre a página dela no GitHub"', (await verI(p)).name === 'Veja as novidades desta versão: abre a página dela no GitHub', await verI(p));
  ok('in Portuguese: "Atualizar", "Contas", "Abrir contas", and the tooltip', pt.up === 'Atualizar' && pt.acc === 'Contas' && pt.btn === 'Abrir contas' && /^A versão 1\.0\.3 saiu/.test(s.upTitle), [pt, s.upTitle]);
  await p.context().close();
  // ---- lang-72: told by the main process as soon as GitHub answers (no focus, no 10-minute wait)
  p = await open(b, { extraInit: STUB(false) + `\n  __bridgeObject.onUpdate = cb => { window.__up.cb = cb; };` }); await p.waitForTimeout(400);
  ok('the window listens for "GitHub answered" (onUpdate)', await p.evaluate(() => typeof window.__up.cb === 'function'));
  await p.evaluate(() => { window.__up.avail = true; window.__up.cb(); }); await p.waitForTimeout(300);
  ok('...told: the Update button shows at once, without the window being focused', (await bar(p)).upShown);
  ok('no JavaScript errors (told)', p.errors.length === 0, p.errors);
  await p.context().close();
  // ---- lang-72: the word "Update" stays down to 1100 px (the other buttons lose theirs under 1700 px); below, only the gold arrow; the bar always fits
  const word = q => q.evaluate(() => { const bar = document.getElementById('bar'), u = document.getElementById('btnUpdate'), se = document.getElementById('btnSettings').getBoundingClientRect();
    return { word: getComputedStyle(u.querySelector('.bl')).display !== 'none', settingsWord: getComputedStyle(document.querySelector('#btnSettings .bl')).display !== 'none', fits: bar.scrollWidth <= bar.clientWidth + 1 && se.right <= innerWidth }; });
  for (const [lang, w, shows] of [['en', 1600, true], ['en', 1100, true], ['en', 1099, false], ['en', 900, false], ['pt-BR', 1100, true], ['pt-BR', 1099, false], ['en', 800, false], ['pt-BR', 800, false]]) {
    p = await open(b, { extraInit: STUB(true), lang, w, h: 900 }); await feedAll(p); await p.waitForTimeout(400);
    const r = await word(p), ver = await p.evaluate(() => getComputedStyle(document.getElementById('appVer')).display !== 'none');
    ok(lang + ' ' + w + ' px: ' + (shows ? 'the word shows (Settings has only its icon)' : 'only the gold arrow') + ', and the bar fits' + (w < 900 ? ' (lang-72: under 900 px without the version text, the account buttons narrower)' : ''), r.word === shows && !r.settingsWord && r.fits && ver === (w >= 900) && (await verI(p)).shown === ver, [r, ver]);
    await p.context().close();
  }
  // the words at every width: "Restart to update" where there is room, else "Restart", under 1100 px the gold arrow; the bar always fits, also with a wide font (Linux)
  await Promise.all(['en', 'pt-BR'].map(async lang => {
    const q = await open(b, { extraInit: AUTO({ ready: '1.0.3' }), lang, w: 1100, h: 900 }); await feedAll(q); await q.waitForTimeout(400);
    const L = lang === 'en' ? 'Restart to update' : 'Reiniciar para atualizar', S = lang === 'en' ? 'Restart' : 'Reiniciar', bad = [];
    const at = async (w, wide) => { await q.setViewportSize({ width: w, height: 900 }); await q.waitForTimeout(30); return q.evaluate(() => { const bar = document.getElementById('bar'), se = document.getElementById('btnSettings').getBoundingClientRect(), u = document.getElementById('btnUpdate').getBoundingClientRect(); return { fits: bar.scrollWidth <= bar.clientWidth + 1 && se.right <= innerWidth, h: Math.round(u.height) === Math.round(se.height) }; }); };
    for (const w of [800, 1099, 1100, 1219, 1220, 1329, 1330, 1366, 1400, 1459, 1460, 1600, 1699, 1700, 1839, 1840, 1920]) {
      const m = await at(w), says = await label(q), want = w < 1100 ? '' : (w >= 1220 && w <= 1329) || (w >= 1460 && w <= 1699) || w >= 1840 ? L : S;
      if (!m.fits || !m.h || says !== want) bad.push([w, m, says]);
    }
    ok(lang + ', 800 to 1920 px: "' + L + '" where there is room, else "' + S + '", under 1100 px only the gold arrow; the bar always fits', bad.length === 0, bad);
    await q.addStyleTag({ content: '#bar, #bar * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' }); const wide = [];
    for (const w of [1220, 1329, 1366, 1460, 1600, 1699, 1840, 1920]) { const m = await at(w); if (!m.fits || !m.h) wide.push([w, m]); }
    ok('...also with a wide font (Linux)', wide.length === 0, wide);
    await q.context().close();
  }));
  await b.close(); console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAILED ' + e.message + '\n' + e.stack); process.exit(1); });
