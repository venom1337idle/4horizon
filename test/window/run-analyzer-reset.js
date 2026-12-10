// run-analyzer-reset.js (lang-83): the Reset button of Per account (in the Overview): it asks first ("Reset the Hunt Analyzer of every account?"), Cancel / Esc / a click
// elsewhere close the question and nothing happens; Reset asks the main process to press Zerar on every account (api.analyzerReset), and a toast says how it went.
'use strict';
const { chromium } = require('./pw');
const { open, feedAll } = require('./scen');
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + String(JSON.stringify(x)).slice(0, 700))); c ? pass++ : fail++; };
const STUB = `window.__resets = 0; window.__resetAnswer = { action: 'reset', results: [{ n: 1, ok: true }, { n: 2, ok: true }, { n: 3, ok: true }, { n: 4, ok: true }] };
  __bridgeObject.analyzerReset = async () => { window.__resets++; return window.__resetAnswer; };`;
(async () => {
  const b = await chromium.launch();
  for (const lang of ['en', 'pt-BR']) {
    const p = await open(b, { w: 1700, h: 1000, extraInit: STUB, lang: lang }); await feedAll(p); await p.waitForTimeout(800);
    if (!(await p.dash().evaluate(() => document.getElementById('btnZerar').getBoundingClientRect().width > 0))) { await p.click('#btnSimple'); await p.waitForTimeout(500); }          // (the Overview is on screen in Simple)
    const D = p.dash(), look = () => D.evaluate(() => { const bt = document.getElementById('btnZerar'), ask = document.getElementById('zerarAsk'), r = bt.getBoundingClientRect(), h = document.querySelector('#tableCard .h').getBoundingClientRect();
      return { text: bt.textContent.trim(), tip: bt.title, shown: r.width > 0, inHeader: r.top >= h.top - 2 && r.bottom <= h.bottom + 2, right: h.right - r.right, ask: !ask.classList.contains('hidden'), q: ask.querySelector('.q').textContent, yes: document.getElementById('zerarYes').textContent, no: document.getElementById('zerarNo').textContent }; });
    const resets = () => p.evaluate(() => window.__resets);
    let v = await look();
    if (lang === 'en') {
      ok('a Reset button in the Per account header, at its right end, with ↻', v.shown && v.inHeader && v.right < 40 && v.text === '↻Reset', v);
      ok('...its tooltip says what it does (Zerar on every account, the session starts over)', /^Reset the Hunt Analyzer of every account, like pressing its Zerar button on each one\. The hunt session starts over/.test(v.tip), v.tip);
      ok('...no question shown at first', !v.ask);
      await D.click('#btnZerar'); v = await look();
      ok('a click asks first: "Reset the Hunt Analyzer of every account?" with Cancel and Reset; nothing pressed yet', v.ask && v.q === 'Reset the Hunt Analyzer of every account?' && v.no === 'Cancel' && v.yes === 'Reset' && (await resets()) === 0, v);
      await D.click('#zerarNo'); v = await look();
      ok('...Cancel closes it, nothing pressed', !v.ask && (await resets()) === 0, v);
      await D.click('#btnZerar'); await D.press('#zerarNo', 'Escape'); v = await look();
      ok('...Esc closes it too', !v.ask && (await resets()) === 0);
      await D.click('#btnZerar'); await D.click('#tableWrap', { position: { x: 20, y: 20 } }).catch(() => {}); v = await look();
      ok('...and a click elsewhere', !v.ask && (await resets()) === 0);
      await D.click('#btnZerar'); await D.click('#zerarYes'); await p.waitForTimeout(300); v = await look();
      const toast = await p.evaluate(() => { const t = document.getElementById('toast'); return t ? { text: t.textContent, warn: t.classList.contains('warn') } : null; });
      ok('Reset: the main process is asked once, the question closes, a toast says "Hunt Analyzer reset on 4 accounts"', (await resets()) === 1 && !v.ask && toast && /Hunt Analyzer reset on 4 accounts/.test(toast.text) && !toast.warn, [toast, v]);
      await p.evaluate(() => { window.__resetAnswer = { action: 'reset', results: [{ n: 1, ok: true }, { n: 2, ok: false, reason: 'reset button not found' }, { n: 3, ok: false, reason: 'not signed in' }] }; });
      await D.click('#btnZerar'); await D.click('#zerarYes'); await p.waitForTimeout(300);
      const t2 = await p.evaluate(() => { const t = document.getElementById('toast'); return { text: t.textContent, warn: t.classList.contains('warn') }; });
      ok('...an account that failed is named, with why (a warning)', t2.warn && /Hunt Analyzer reset on 1 account · Account 2: its Zerar button was not found · Account 3: not signed in/.test(t2.text), t2);
    } else {
      await D.click('#btnZerar'); v = await look();
      ok('Portuguese: "Zerar", the question and its buttons, the tooltip', v.text === '↻Zerar' && v.q === 'Zerar o Hunt Analyzer de todas as contas?' && v.no === 'Cancelar' && v.yes === 'Zerar' && /^Zera o Hunt Analyzer de todas as contas/.test(v.tip), v);
      await D.click('#zerarYes'); await p.waitForTimeout(300);
      const t3 = await p.evaluate(() => document.getElementById('toast').textContent);
      ok('...the toast in Portuguese', /Hunt Analyzer zerado em 4 contas/.test(t3), t3);
    }
    await p.close();
  }
  await b.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAILED ' + e.message + '\n' + e.stack); process.exit(1); });
