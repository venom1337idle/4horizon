// run-analyzer-reset.js (lang-83): "Reset" (Per account, in the Overview) presses the Zerar button of the Hunt Analyzer on every account, on pages that stand in for the game:
// it opens the analyzer where it is closed, presses Zerar inside it (never a "Zerar" elsewhere on the page), and closes it again where it was closed.
const { chromium } = require('./pw');
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + JSON.stringify(x))); c ? pass++ : fail++; };
const page = cfg => { cfg = Object.assign({ open: false, login: false, noZerar: false, tipOnly: false }, cfg || {});
  return `<!doctype html><meta charset=utf-8><body style="margin:0;background:#222;color:#eee;font:12px sans-serif;width:1100px;height:760px">
<div id="menu" style="position:fixed;top:6px;left:6px;display:flex;gap:6px"><div class="mi" style="padding:10px;border:1px solid #555"><span>Centro</span></div><div class="mi" id="an" style="padding:10px;border:1px solid #555"><span>Análise</span></div></div>
<div style="position:fixed;left:600px;top:600px"><button id="other">Zerar</button></div>
${cfg.login ? '<input type="password" style="position:fixed;top:300px;left:300px">' : ''}
<script>
const cfg = ${JSON.stringify(cfg)}; window.__resets = 0; window.__other = 0;
document.getElementById('other').onclick = () => { window.__other++; };
function openWin() {
  if (document.getElementById('ha')) return;
  const w = document.createElement('div'); w.id = 'ha'; w.style.cssText = 'position:fixed;top:110px;left:40px;width:380px;height:440px;background:#123;border:1px solid #6c6';
  const z = cfg.noZerar ? '' : cfg.tipOnly ? '<button class="zr" title="Zerar os contadores da sessão" style="margin-left:40px">\\u21bb</button>' : '<button class="zr" title="Zerar os contadores da sessão" style="margin-left:40px">\\u21bb Zerar</button>';
  w.innerHTML = '<div style="padding:12px"><span>HUNT ANALYZER</span>' + z + '</div><div style="padding:12px">sess\\u00e3o atual</div><button class="x" style="position:absolute;top:8px;right:8px;width:28px;height:28px">\\u2715</button>';
  document.body.appendChild(w);
  w.querySelector('.x').addEventListener('click', () => w.remove());
  const zr = w.querySelector('.zr'); if (zr) zr.addEventListener('click', () => { window.__resets++; });
}
document.getElementById('an').addEventListener('click', () => { if (document.getElementById('ha')) document.getElementById('ha').remove(); else openWin(); });
if (cfg.open) openWin();
</script>`; };
const open = async (ctx, cfg) => { const p = await ctx.newPage(); await p.setContent(page(cfg)); await p.waitForTimeout(40); return p; };
const guestOf = p => ({ executeJavaScript: code => p.evaluate(code), p });
const state = p => p.evaluate(() => ({ open: !!document.getElementById('ha'), resets: window.__resets, other: window.__other }));

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1100, height: 760 } });
  const A = require('./analyzer'), accounts = require('./accounts');
  const setGuests = o => { Object.keys(accounts._guests).forEach(k => delete accounts._guests[k]); Object.keys(o).forEach(k => { accounts._guests[k] = guestOf(o[k]); }); };
  A._reset();
  const pg = { 1: await open(ctx), 2: await open(ctx, { open: true }), 3: await open(ctx, { tipOnly: true }), 4: await open(ctx) };
  setGuests(pg);
  let r = await A.resetAll();
  const s = {}; for (const n of [1, 2, 3, 4]) s[n] = await state(pg[n]);
  ok('Reset: Zerar pressed once on every account', r.action === 'reset' && r.results.length === 4 && r.results.every(x => x.ok) && [1, 2, 3, 4].every(n => s[n].resets === 1), [r, s]);
  ok('...the analyzer closed again where it was closed, left open where it was open', !s[1].open && s[2].open && !s[3].open && !s[4].open, s);
  ok('...found by the game’s tooltip too (a button with only the icon)', s[3].resets === 1);
  ok('...never a "Zerar" outside the Hunt Analyzer', [1, 2, 3, 4].every(n => s[n].other === 0), s);
  ok('...the report says what it did', A.lastInfo() && A.lastInfo().action === 'reset' && A.lastInfo().results.length === 4, A.lastInfo());
  const p5 = { 1: await open(ctx, { login: true }), 2: await open(ctx, { noZerar: true }) }; setGuests(p5);
  r = await A.resetAll();
  const r1 = r.results.find(x => x.n === 1), r2 = r.results.find(x => x.n === 2), s2 = await state(p5[2]);
  ok('a screen not signed in: said so, nothing pressed', r1 && !r1.ok && r1.reason === 'not signed in', r1);
  ok('no Zerar in the analyzer: said so, and the analyzer closed again', r2 && !r2.ok && r2.reason === 'reset button not found' && !s2.open && s2.other === 0, [r2, s2]);
  setGuests({}); r = await A.resetAll();
  ok('no game screen: nothing to do', r.action === 'none' && r.results.length === 0, r);
  // the request answers only the app's own window (the fake Electron of run-analyzer.js)
  const Module = require('module'), handlers = {};
  const stub = { app: { whenReady: () => new Promise(() => {}), getAppPath: () => __dirname, getLocale: () => 'en-US', getPath: () => __dirname }, BrowserWindow: { fromWebContents: wc => (wc && wc.ours ? {} : null) }, ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; }, on() {} } };
  const orig = Module._load; Module._load = function (req) { return req === 'electron' ? stub : orig.apply(this, arguments); };
  Object.keys(require.cache).filter(k => /analyzer\.js|settings\.js|accounts\.js/.test(k)).forEach(k => delete require.cache[k]);
  const A2 = require('./analyzer'), acc2 = require('./accounts'); A2.init(); Module._load = orig;
  const pz = await open(ctx); acc2._guests[2] = guestOf(pz);
  ok('the request exists; a game panel gets nothing and nothing is pressed', typeof handlers['analyzer:reset'] === 'function' && (await handlers['analyzer:reset']({ sender: { ours: false } })) === null && (await state(pz)).resets === 0, Object.keys(handlers));
  const rr = await handlers['analyzer:reset']({ sender: { ours: true } });
  ok('...our own window gets the answer, and Zerar is pressed', rr && rr.action === 'reset' && rr.results[0].ok && (await state(pz)).resets === 1, rr);
  await b.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAILED', e && e.stack); process.exit(1); });
