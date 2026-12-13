// run-safari-ui.js (lang-85): the Safari card of the Overview (owner's style 2026-12-12): one column per account that has a run, up to 3 tiles side by side,
// each with the % done (big), the time LEFT (from full to zero) and a bar that fills; done: 100%, a full blue bar, "Done · press Pegar"; no card when no run
const { chromium } = require('./pw');
const { open, feedAll } = require('./scen');
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + String(JSON.stringify(x)).slice(0, 700))); c ? pass++ : fail++; };
const H = 3600e3;
const look = p => p.dash().evaluate(() => {
  const card = document.getElementById('safariCard');
  return { shown: !card.classList.contains('hidden') && getComputedStyle(card).display !== 'none', cols: Array.from(document.querySelectorAll('#safariGrid .eggcol')).map(c => ({ name: c.querySelector('.top').textContent.replace(/\s+/g, ' ').trim(),
    tiles: Array.from(c.querySelectorAll('.saf')).map(r => ({ pct: r.querySelector('b').textContent, time: r.querySelector('.tl').textContent, bar: r.querySelector('.sbar > i').style.width, nm: r.querySelector('.nm').textContent, hn: r.querySelector('.hn').textContent,
      done: r.classList.contains('done'), title: r.title, top: Math.round(r.getBoundingClientRect().top), w: Math.round(r.getBoundingClientRect().width), barBg: getComputedStyle(r.querySelector('.sbar > i')).backgroundColor })) })) };
});
(async () => {
  const b = await chromium.launch();
  let p = await open(b, { w: 1700, h: 1000 }); await feedAll(p);
  await p.evaluate(() => { if (!ui.simple) document.getElementById('btnSimple').click(); }); await p.waitForTimeout(300);
  let v = await look(p);
  ok('no account has a Pokémon in the Safari: no card', !v.shown && v.cols.length === 0, v);
  const now = await p.evaluate(() => Date.now());
  const r = (slot, name, hunt, hours, done, extra) => Object.assign({ slot: slot, speciesId: 1, name: name, shiny: false, huntId: 'x', hunt: hunt, mode: 'gold', hours: hours, startAt: now - done * hours * H, endAt: now + (1 - done) * hours * H }, extra || {});
  await p.s(2, { safariSlots: 3, safari: [r(2, 'Gligar', 'Caverna', 2, 1.1), r(0, 'Blaziken', 'Bosque dos Treecko', 6, 0.37), r(1, 'Turtwig', 'Rochas', 6, 0, { shiny: true })] });
  await p.s(3, { safariSlots: 1, safari: [] });
  await p.waitForTimeout(1400);
  v = await look(p);
  ok('only the accounts with a run: trainer2, "3 / 3"', v.shown && v.cols.length === 1 && v.cols[0].name === 'trainer23 / 3', v.cols.map(c => c.name));
  const T = v.cols[0].tiles;
  ok('three tiles side by side, in slot order', T.length === 3 && T[0].top === T[1].top && T[1].top === T[2].top && T.map(x => x.nm).join('|') === 'Blaziken|✦ Turtwig|Gligar', T.map(x => [x.nm, x.top]));
  ok('the % done and the time LEFT: 37% with 3h 47m, a new run 0% with 6h 0m; the bar as wide as the %', T[0].pct === '37%' && T[0].time === '3h 47m' && T[0].bar === '37%' && T[1].pct === '0%' && T[1].time === '6h 0m' && T[1].bar === '0%', T.map(x => [x.pct, x.time, x.bar]));
  ok('the Pokémon (a shiny with its star) and the hunt under the bar; the tooltip says it all', T[0].hn === 'Bosque dos Treecko' && T[0].title === 'Blaziken · Bosque dos Treecko · 6h · 37% · ends in 3h 47m', T[0].title);
  ok('a run that is done: 100%, "Done · press Pegar", a full blue bar', T[2].pct === '100%' && T[2].time === 'Done · press Pegar' && T[2].bar === '100%' && T[2].done && T[2].barBg === 'rgb(90, 180, 240)' && !T[0].done, T[2]);
  await p.clock.setFixedTime(new Date(now + 3 * H)); await p.dash().evaluate(() => renderAll()); await p.waitForTimeout(200);
  v = await look(p);
  ok('three hours later the tiles move on by themselves (37% → 87%, 3h 47m → 47m)', v.cols[0].tiles[0].pct === '87%' && v.cols[0].tiles[0].time === '47m', v.cols[0].tiles[0]);
  await p.s(2, { safari: [] }); await p.waitForTimeout(1400);
  v = await look(p);
  ok('no run left (Pegar on all): the card goes', !v.shown && v.cols.length === 0, v);
  ok('no JavaScript errors', p.errors.length === 0, p.errors);
  await p.context().close();
  // Portuguese
  p = await open(b, { w: 1700, h: 1000, lang: 'pt-BR' }); await feedAll(p);
  await p.evaluate(() => { if (!ui.simple) document.getElementById('btnSimple').click(); }); await p.waitForTimeout(300);
  const n2 = await p.evaluate(() => Date.now());
  await p.s(1, { safariSlots: 2, safari: [{ slot: 0, name: 'Blaziken', hunt: 'Bosque', hours: 1, startAt: n2 - 2 * H, endAt: n2 - H }, { slot: 1, name: 'Eevee', hunt: 'Bosque', hours: 6, startAt: n2 - H, endAt: n2 + 5 * H }] }); await p.waitForTimeout(1400);
  v = await look(p);
  const head = await p.dash().evaluate(() => document.querySelector('#safariCard .h').textContent.trim());
  const headTip = await p.dash().evaluate(() => document.querySelector('#safariCard .h .tipTitle').title);
  ok('in Portuguese: the title "Safari" with its tooltip, "Concluído · aperte Pegar", "termina em" in the tooltip', head === 'Safari' && /^Os Pokémon treinando no Safari/.test(headTip) && v.cols[0].tiles[0].time === 'Concluído · aperte Pegar' && /termina em 5h 0m$/.test(v.cols[0].tiles[1].title), [head, v.cols]);
  ok('no JavaScript errors (Portuguese)', p.errors.length === 0, p.errors);
  await b.close(); console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAILED ' + e.message + '\n' + e.stack); process.exit(1); });
