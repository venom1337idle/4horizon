// run-summary-short.js (lang-85, owner 2026-12-14): in a short window the Summary hides lines to fit (tight, tighter, tightest); the shinies of all time
// stay anyway, on lines that are there in any case: "✦ 5 / 512" at the right end of the ⏱ line of a card, "✦ 13 / 1.9K" in the Session header.
const { chromium } = require('./pw');
const { open, feedAll } = require('./scen');
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + JSON.stringify(x).slice(0, 600))); c ? pass++ : fail++; };
const look = fr => fr.evaluate(() => {
  const vis = e => !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
  const body = document.getElementById('sideBody');
  const head = document.querySelector('#sideBody .sess .sec-h .sx');
  return {
    cls: document.body.className, fits: body.scrollHeight <= body.clientHeight + 1,
    grid: vis(document.querySelector('#sideBody .sess .grid4')),
    head: head ? { vis: vis(head), text: head.textContent, tip: head.title } : null,
    cards: Array.from(document.querySelectorAll('#sideBody .acard')).map(c => {
      const ln = c.querySelector('.ln.btime'), sx = ln && ln.querySelector('.sx'), r = ln && ln.getBoundingClientRect();
      return { dim: vis(c.querySelector('.ln.dim')), sx: sx ? { vis: vis(sx), text: sx.textContent, tip: sx.title, right: Math.round(ln.getBoundingClientRect().right - sx.getBoundingClientRect().right) } : null, lnH: r ? Math.round(r.height) : 0 };
    })
  };
});

(async () => {
  const b = await chromium.launch();
  const run = async (h, lang) => {
    const p = await open(b, { w: 1400, h, lang });
    await feedAll(p);
    await p.evaluate(() => { if (ui.simple) document.getElementById('btnSimple').click(); if (!ui.panel) document.getElementById('btnPanel').click(); }); await p.waitForTimeout(300);
    await p.s(1, { shinyAll: { caught: 5, balls: 512 } }); await p.s(2, { shinyAll: { caught: 3, balls: 840 } }); await p.s(3, { shinyAll: { caught: 4, balls: 401 } });
    await p.waitForTimeout(400); await p.dash().evaluate(() => renderAll()); await p.waitForTimeout(200);
    const v = await look(p.dash()); return { p, v };
  };
  // a tall window: nothing is hidden, the short forms are not shown
  let { p, v } = await run(1300);
  ok('a tall window: no step, the Session tiles and the shiny line of each card show', !/tight/.test(v.cls) && v.grid && v.cards.every(c => c.dim), v);
  ok('...and the short forms are not shown (the Session header, the ⏱ lines)', (!v.head || !v.head.vis) && v.cards.every(c => !c.sx || !c.sx.vis), v);
  await p.context().close();
  // 780 px, like a user's PC: tighter (the shiny line of the cards hidden), the tiles still there
  ({ p, v } = await run(780));
  ok('780 px: the cards drop their shiny line (tighter) but keep the Session tiles', /tighter/.test(v.cls) && !/tightest/.test(v.cls) && v.grid && v.cards.every(c => !c.dim), v.cls);
  ok('...each card whose Perfil was opened shows "✦ 5 / 512" at the right end of its ⏱ line, on one line', v.cards[0].sx && v.cards[0].sx.vis && v.cards[0].sx.text.replace(/\s+/g, ' ').trim() === '✦ 5 / 512' && v.cards[0].sx.right <= 1 && v.cards.every(c => c.lnH <= 16), v.cards);
  ok('...with the tooltip of the full one (all time, balls, 1 shiny per N balls)', /^All time \(the game’s Perfil\): 5 shinies captured, 512 balls spent at shinies, 1 shiny per 102 balls\.$/.test(v.cards[0].sx.tip), v.cards[0].sx.tip);
  ok('...an account that never opened Perfil shows nothing there', v.cards[3] && !v.cards[3].sx, v.cards[3]);
  ok('...the Session header shows nothing yet (its tiles are there)', !v.head || !v.head.vis, v.head);
  ok('...and the Summary still fits', v.fits, v);
  await p.context().close();
  // 700 px: tightest (the four Session tiles hidden): the total goes in the Session header
  ({ p, v } = await run(700));
  ok('700 px: the four Session tiles are hidden (tightest)', /tightest/.test(v.cls) && !v.grid, v.cls);
  ok('...the Session header shows the all-time total of the known accounts: "✦ 12 / 1.8K"', v.head && v.head.vis && v.head.text.replace(/\s+/g, ' ').trim() === '✦ 12 / 1.8K', v.head);
  ok('...its tooltip names the account that never opened Perfil', /^Shinies captured \/ balls spent at shinies, all time, as the game’s Perfil counts them: 12 \/ 1,753, 1 shiny per 146 balls\. Open Perfil on .+ in the game to count their shinies too\.$/.test(v.head.tip), v.head.tip);
  ok('...the ⏱ lines keep theirs, and the Summary still fits', v.cards.slice(0, 3).every(c => c.sx && c.sx.vis) && v.fits, v);
  ok('no JavaScript errors', p.errors.length === 0, p.errors);
  await p.context().close();
  // Portuguese
  ({ p, v } = await run(700, 'pt-BR'));
  ok('in Portuguese too: the header total and the tooltip in Portuguese', v.head && v.head.vis && /^Shinies capturados/.test(v.head.tip) && v.cards[0].sx && v.cards[0].sx.vis && /^Desde sempre/.test(v.cards[0].sx.tip), [v.head, v.cards[0].sx]);
  ok('no JavaScript errors (Portuguese)', p.errors.length === 0, p.errors);
  await b.close(); console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAILED ' + e.message + '\n' + e.stack); process.exit(1); });
