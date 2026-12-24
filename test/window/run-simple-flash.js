// run-simple-flash.js: switching Simple on and off with the Summary panel shown: the Summary keeps its own width in every frame that is drawn (2026-12-24, the owner recorded it
// filling the whole window for an instant: the frame of the dashboard is resized at once, but its "layout" message arrives a moment later).
const { chromium } = require('./pw'); const { open, feedAll } = require('./scen');
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + JSON.stringify(x))); c ? pass++ : fail++; };
(async () => {
  const b = await chromium.launch(), p = await open(b, { w: 1700, h: 950, lang: 'en' }), d = p.dash(); await feedAll(p);
  await p.evaluate(() => { if (!ui.panel) document.getElementById('btnPanel').click(); if (ui.simple) document.getElementById('btnSimple').click(); }); await p.waitForTimeout(400);
  const only = await d.evaluate(() => ({ side: document.getElementById('side').getBoundingClientRect().width, win: window.innerWidth }));
  ok('only the Summary: it fills its own column', only.win > 300 && only.win <= 336 && Math.abs(only.side - only.win) <= 1, only);
  // the moment between the two: the frame is already wide, the message has not arrived (and the other way round)
  await p.evaluate(() => document.getElementById('btnSimple').click()); await p.waitForTimeout(400);
  const mid = await d.evaluate(() => { const B = document.body.classList, had = B.contains('no-main'); B.add('no-main'); const w = document.getElementById('side').getBoundingClientRect().width; if (!had) B.remove('no-main'); return { w, win: window.innerWidth, had }; });
  ok('a wide frame that still has the "only the Summary" layout: the Summary does not take over the window', !mid.had && mid.win > 1500 && mid.w <= 336, mid);
  // the real buttons, every frame that is drawn
  await d.evaluate(() => { window.__w = []; const s = document.getElementById('side'), f = () => { window.__w.push(Math.round(s.getBoundingClientRect().width)); window.__raf = requestAnimationFrame(f); }; new ResizeObserver(f).observe(s); f(); });
  for (let i = 0; i < 12; i++) { await p.evaluate(() => document.getElementById('btnSimple').click()); await p.waitForTimeout(120); }
  const w = await d.evaluate(() => window.__w); ok('...with the real button, twelve times: never wider than its column in any frame', w.length > 12 && Math.max(...w) <= 336, [w.length, Math.max(...w), w.filter(x => x > 336).length]);
  const end = await d.evaluate(() => ({ side: Math.round(document.getElementById('side').getBoundingClientRect().width), main: document.getElementById('mainCol').getBoundingClientRect().width })); ok('...and it ends as it should: the Summary beside the Overview', end.side === 336 && end.main > 1000, end);
  ok('no error in the page', p.errors.length === 0, p.errors); await b.close(); console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL  ' + e.stack); process.exit(1); });
