// run-vault.js (lang-52): the saved passwords with the async safeStorage of newer Electron, the old one of older Electron, and the move from one to the other
// (a password saved the old way is read, then saved again the new way, once). With stand-ins for safeStorage; the real accounts.js on top.
const fs = require('fs'), path = require('path');
const electron = require('electron');
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + String(JSON.stringify(x)).slice(0, 400))); c ? pass++ : fail++; };
const V = require('./vault');
// stand-ins: the old functions write "S:" + text, the async ones "A:" + text (in the real thing both are DPAPI, here they must be told apart)
const oldFns = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from('S:' + s), decryptString: b => { const t = b.toString(); if (!t.startsWith('S:')) throw new Error('bad data'); return t.slice(2); } };
const asyncFns = (shape) => ({ isAsyncEncryptionAvailable: async () => true, encryptStringAsync: async s => Buffer.from('A:' + s),
  decryptStringAsync: async b => { const t = b.toString(); if (!/^[AS]:/.test(t)) throw new Error('bad data'); return shape === 'string' ? t.slice(2) : { result: t.slice(2), shouldReEncrypt: t.startsWith('S:') }; } });
const use = s => { V._set(s); V._reset(); };

(async () => {
  // ---- newer Electron: both sets
  use(Object.assign({}, oldFns, asyncFns('object')));
  ok('newer Electron: encryption available, through the async functions', (await V.available()) === true && V.info().api === 'async');
  const e1 = await V.encrypt('hunter2');
  ok('...a password is saved the new way ("a1:" + base64), and the old function is not used', e1.startsWith('a1:') && Buffer.from(e1.slice(3), 'base64').toString() === 'A:hunter2', e1);
  let d = await V.decrypt(e1);
  ok('...and read back with decryptStringAsync (its { result } answer), nothing to move', d && d.text === 'hunter2' && d.migrate === false, d);
  const old = Buffer.from('S:oldpass').toString('base64');
  d = await V.decrypt(old);
  ok('a password saved by an older version (plain base64): read with the old function, and marked to be saved again the new way', d && d.text === 'oldpass' && d.migrate === true, d);
  // ---- Linux without a secret store: Electron's "basic_text" encrypts with a fixed password, which is no encryption
  use(Object.assign({}, oldFns, asyncFns('object'), { getSelectedStorageBackend: () => 'basic_text' }));
  let threwB = false; try { await V.encrypt('hunter2'); } catch (e) { threwB = /basic_text/.test(e.message); }
  ok('Linux, no secret store (basic_text): encryption counts as NOT available and encrypt refuses, so no password is saved', (await V.available()) === false && threwB && /basic_text/.test(V.info().lastError), V.info());
  use(Object.assign({}, oldFns, asyncFns('object'), { getSelectedStorageBackend: () => 'gnome_libsecret' }));
  ok('...with GNOME Keyring (gnome_libsecret) or KWallet it is available and saves as before', (await V.available()) === true && (await V.encrypt('x')).startsWith('a1:'));
  use(Object.assign({}, oldFns, asyncFns('object'), { getSelectedStorageBackend: () => { throw new Error('not on this system'); } }));
  ok('...and a getSelectedStorageBackend that throws (not Linux) changes nothing', (await V.available()) === true);
  // ---- the async answer as plain text
  use(Object.assign({}, oldFns, asyncFns('string')));
  d = await V.decrypt(await V.encrypt('x1'));
  ok('decryptStringAsync answering the text itself (the other shape it may have) works too', d && d.text === 'x1', d);
  // ---- a future Electron: the old functions are gone
  use(asyncFns('object'));
  d = await V.decrypt(old);
  ok('a future Electron without the old functions: an old password is read with decryptStringAsync and marked to move', d && d.text === 'oldpass' && d.migrate === true, d);
  // ---- an older Electron: only the old functions
  use(oldFns);
  ok('an older Electron (no async functions): the old functions, as before', (await V.available()) === true && V.info().api === 'sync');
  const e2 = await V.encrypt('legacy');
  d = await V.decrypt(e2);
  ok('...saved as before (plain base64) and read back, nothing to move', !e2.startsWith('a1:') && d && d.text === 'legacy' && d.migrate === false, [e2, d]);
  ok('...a password saved the new way cannot be read there: null (no crash)', (await V.decrypt(e1)) === null && V.info().failed === 1);
  // ---- no encryption
  use(null);
  ok('no safeStorage at all: not available, and nothing can be saved', (await V.available()) === false && V.info().api === 'none' && await V.encrypt('x').then(() => false, () => true));
  use({ isAsyncEncryptionAvailable: async () => false, encryptStringAsync: async () => Buffer.from('x'), decryptStringAsync: async () => 'x' });
  ok('the system says encryption is not available: not available', (await V.available()) === false);
  use(Object.assign({}, oldFns, asyncFns('object')));
  ok('damaged or empty data: null, counted, no crash', (await V.decrypt('a1:%%%')) === null && (await V.decrypt('')) === null && (await V.decrypt(null)) === null && V.info().failed === 1, V.info());

  // ---- through the real accounts.js
  const UD = electron._USERDATA; fs.mkdirSync(UD, { recursive: true });
  const file = path.join(UD, 'accounts.json'); try { fs.unlinkSync(file); } catch (e) {}
  use(Object.assign({}, oldFns, asyncFns('object')));
  const A = require('./accounts'); A._setStagger && A._setStagger(0); A._setRetry && A._setRetry(0); A._setWaits && A._setWaits({ captcha: 0, step: 0, form: 0, settle: 0 });
  const H = electron._handlers, WIN = { sender: electron._WINDOW };
  let r = await H['accounts:save'](WIN, { rows: [{ n: 1, name: 'one', user: 'u1', password: 'newpass' }], autoLogin: false });
  let saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok('Accounts › Save: the password is stored the new way (a1:...), never in plain text', r && r.ok === true && saved.rows[1].pass.startsWith('a1:') && !JSON.stringify(saved).includes('newpass'), [r, saved.rows[1]]);
  const desc = await H['accounts:get'](WIN);
  ok('Accounts window: "encryption available" and "has a password", never the password itself', desc && desc.encryption === true && desc.rows[0].hasPassword === true && !JSON.stringify(desc).includes('newpass'), desc);
  // a password saved by an older version, then a login: read, used, and saved again the new way
  saved.rows[2] = { name: 'two', user: 'u2', pass: Buffer.from('S:oldsecret').toString('base64') }; fs.writeFileSync(file, JSON.stringify(saved));
  const typed = [];
  A.registerGuest(2, { isDestroyed: () => false, executeJavaScript: async code => { typed.push(code); return { ok: true }; }, once() {}, on() {}, getURL: () => 'https://pokehorizonidle.com/' });
  const res = await A.loginOne(2);
  saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok('Log in with a password saved the old way: it is typed into the game\u2019s form', res && res.ok !== false && typed.some(c => c.includes('"oldsecret"')), [res, typed.length]);
  ok('...and saved again the new way, once (a1:...), the rest of the file untouched', saved.rows[2].pass.startsWith('a1:') && saved.rows[2].user === 'u2' && saved.rows[1].pass.startsWith('a1:') && V.info().migrated === 1 && !JSON.stringify(saved).includes('oldsecret'), [saved.rows[2], V.info()]);
  await A.loginOne(2);
  ok('...a second login reads the new form, nothing to move again', V.info().migrated === 1);
  use(Object.assign({}, oldFns, { isAsyncEncryptionAvailable: async () => false }));
  r = await H['accounts:save'](WIN, { rows: [{ n: 3, name: 'three', user: 'u3', password: 'p3' }], autoLogin: false });
  saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok('no encryption: the password is NOT saved (the rest is), and the window is told', r && r.warning === 'no-encryption' && saved.rows[3] && !saved.rows[3].pass && !JSON.stringify(saved).includes('p3"'), [r, saved.rows[3]]);
  const dsrc = fs.readFileSync('diag.js', 'utf8'), asrc = fs.readFileSync('accounts.js', 'utf8');
  ok('nothing calls the old functions directly any more (only vault.js chooses), and the Diagnostics know vault.js', !/safeStorage\.(isEncryptionAvailable|encryptString|decryptString)\(/.test(asrc + dsrc) && /\['vault\.js', 'password encryption/.test(dsrc));
  const Core = require('./diag-core');
  const self = vv => { const r = Core.analyse({ main: { meta: {}, settings: { accounts: { saved: 2, withPassword: 2, autoLogin: true, encryption: true, vault: vv } } }, ui: {} }); return r.report; };
  ok('Diagnostics: the self-check says which functions keep the passwords, and how many moved to the new form', /password encryption: Electron’s new functions · 3 moved to the new form/.test(self({ api: 'async', migrated: 3, failed: 0 })));
  ok('...and when some could not be read, to type them again in Accounts', /password encryption: Electron’s old functions · 1 could not be read \(type them again in Accounts\)/.test(self({ api: 'sync', migrated: 0, failed: 1 })));
  // ---- lang-85 (a user's report 2026-12-13): signing a panel out of the game
  // the part that runs in the game page: it erases what the game's own sign-out erases (and the whole sessionStorage), nothing else
  const mkStore = o => ({ d: Object.assign({}, o), getItem(k) { return k in this.d ? this.d[k] : null; }, removeItem(k) { delete this.d[k]; }, clear() { this.d = {}; }, get length() { return Object.keys(this.d).length; } });
  global.localStorage = mkStore({ 'idle:last-account': 'account-b', 'idle:session': '1', 'idle:tokens': '{}', 'idle:locale': 'pt-BR', 'idle:attribution': 'x' });
  global.sessionStorage = mkStore({ 'idle:account': 'account-b', 'idle:ref': 'y' });
  const erased = A.signOutInPage();
  ok('in the game page: the game’s login keys and the sessionStorage are erased; the game’s other settings (its language) stay', erased === 5 && JSON.stringify(Object.keys(localStorage.d).sort()) === '["idle:attribution","idle:locale"]' && sessionStorage.length === 0, [erased, localStorage.d, sessionStorage.d]);
  delete global.localStorage; delete global.sessionStorage;
  // the panel: the page script, its session cookies only (a lasting one, like Cloudflare's, stays), then a reload
  const mkPanel = () => { const P = { ran: [], removed: [], reloads: 0 };
    P.wc = { isDestroyed: () => false, executeJavaScript: async code => { P.ran.push(code); return /signOutInPage/.test(code) ? 2 : { ok: true }; }, once() {}, on() {}, getURL: () => 'https://pokehorizonidle.com/',
      reload: () => { P.reloads++; }, session: { cookies: { get: async () => [{ name: 'sid', domain: 'pokehorizonidle.com', path: '/', session: true }, { name: 'cf_clearance', domain: '.pokehorizonidle.com', path: '/', session: false }],
        remove: async (url, name) => { P.removed.push(url + ' ' + name); } } } };
    return P; };
  const P4 = mkPanel(); A.registerGuest(4, P4.wc);
  let so = await A.signOutPanel(4);
  ok('signing a panel out: the page script runs there, its session cookie goes, the lasting Cloudflare cookie stays, the page is loaded again', so.ok === true && so.page === 2 && so.cookies === 1 && JSON.stringify(P4.removed) === '["https://pokehorizonidle.com/ sid"]' && P4.reloads === 1 && P4.ran.some(c => /sessionStorage\.clear\(\)/.test(c)), [so, P4.removed]);
  ok('...a panel that is not ready: nothing, and it says so', (await A.signOutPanel(1)).reason === 'panel-not-ready');
  ok('...only our window may ask (not a game panel)', (await H['accounts:signout']({ sender: {} }, 4)).ok === false && (await H['accounts:signout'](WIN, 9)).ok === false && P4.reloads === 1);
  so = await H['accounts:signout'](WIN, 4);
  ok('...the window’s door button: that panel', so.ok === true && P4.reloads === 2);
  // Save: a panel whose e-mail was added, changed or removed is signed out; the same e-mail (other case, spaces) or only a new name / password: not
  use(Object.assign({}, oldFns, asyncFns('object')));
  fs.writeFileSync(file, JSON.stringify({ version: 1, autoLogin: false, rows: { 1: { name: 'a', user: 'First@example.com', pass: 'a1:QTpw' }, 2: { name: 'b', user: 'second@example.com', pass: 'a1:QTpw' }, 3: { name: 'c', user: 'first@example.com', pass: 'a1:QTpw' } } }));
  const PP = {}; [1, 2, 3, 4].forEach(n => { PP[n] = mkPanel(); A.registerGuest(n, PP[n].wc); });
  r = await H['accounts:save'](WIN, { autoLogin: false, rows: [{ n: 1, name: 'renamed', user: ' first@Example.com ', password: 'newpw' }, { n: 2, name: 'b', user: 'first@example.com' }, { n: 3, clearAll: true, name: '', user: '' }, { n: 4, name: 'd', user: 'fourth@example.com', password: 'p4' }] });
  ok('Save: panels 2 (e-mail changed), 3 (removed) and 4 (added) are signed out; panel 1 (the same e-mail, a new name and password) is not', r.ok && JSON.stringify(r.signedOut) === '[{"n":2,"login":true},{"n":3,"login":false},{"n":4,"login":true}]' && PP[1].reloads === 0 && PP[2].reloads === 1 && PP[3].reloads === 1 && PP[4].reloads === 1, [r, [1, 2, 3, 4].map(n => PP[n].reloads)]);
  // the owner's test (2026-12-14): after the sign-out the panel's last game message was ~20 s old, so the login said "already signed in" and pressed nothing
  const D = require('./diag'), keepAge = D.lastFrameAge, keepOpen = D.socketOpen;
  let age = 5; D.lastFrameAge = () => age; D.socketOpen = () => null;
  const mkLoginPanel = () => { const P = { opened: 0, typed: 0, reloads: 0 };
    P.wc = { isDestroyed: () => false, once() {}, on() {}, getURL: () => 'https://pokehorizonidle.com/', reload: () => { P.reloads++; }, session: { cookies: { get: async () => [], remove: async () => {} } },
      executeJavaScript: async code => {
        if (/^\(function signOutInPage/.test(code)) return 1;
        if (/^\(function openLoginInPage/.test(code)) { P.opened++; P.form = true; return { clicked: true, found: true }; }
        if (/^\(function loginFormShown/.test(code)) return !!P.form;
        if (/^\(function loginInPage/.test(code)) { if (!P.form) return { ok: false, reason: 'no-login-form' }; P.typed++; P.form = false; return { ok: true }; }          // (a login closes the window)
        return null; } };
    return P; };
  const rows1 = JSON.parse(fs.readFileSync(file, 'utf8')); rows1.rows[1] = rows1.rows[2]; fs.writeFileSync(file, JSON.stringify(rows1));          // panel 1: never signed out above, with a saved login
  const L1 = mkLoginPanel(); A.registerGuest(1, L1.wc);
  let lr = await A.loginOne(1);
  ok('(as before) a panel that sent game data 5 s ago counts as signed in: nothing is pressed', L1.opened === 0 && lr.ok === false && lr.reason === 'no-login-form', lr);
  await A.signOutPanel(1);
  lr = await A.loginOne(1);
  ok('...but right after 4horizon signed it out, it is signed out (its last game message came before): "Entrar" is pressed and the saved login typed', L1.opened === 1 && L1.typed === 1 && lr.ok === true, [lr, L1]);
  await new Promise(r => setTimeout(r, 1100)); age = 0;
  lr = await A.loginOne(1);
  ok('...and once it sends game data again (after the sign-out), it is signed in again: nothing more is pressed', L1.opened === 1 && lr.reason === 'no-login-form', [lr, L1]);
  D.lastFrameAge = keepAge; D.socketOpen = keepOpen;
  try { fs.unlinkSync(file); } catch (e) {}
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAILED ' + e.message + '\n' + e.stack); process.exit(1); });
